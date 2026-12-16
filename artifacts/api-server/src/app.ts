import path from "node:path";
import express, { type Express } from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import { clerkMiddleware } from "@clerk/express";
import { publishableKeyFromHost } from "@clerk/shared/keys";
import {
  CLERK_PROXY_PATH,
  clerkProxyMiddleware,
  getClerkProxyHost,
} from "./middlewares/clerkProxyMiddleware";
import router from "./routes";
import { logger } from "./lib/logger";
import { csrfOriginCheck } from "./lib/security";
import { verifyStripeWebhookEvent } from "./lib/stripe";
import {
  markOrderPaidIdempotently,
  releaseOrderReservation,
} from "./lib/checkout-engine";

const app: Express = express();

app.set("trust proxy", 1);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);

// Security headers including Content Security Policy and HSTS
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "same-site" },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "https://*.clerk.accounts.dev", "https://js.stripe.com"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
        imgSrc: ["'self'", "data:", "blob:", "https:"],
        connectSrc: ["'self'", "https://*.clerk.accounts.dev", "https://api.stripe.com"],
        frameSrc: ["'self'", "https://checkout.stripe.com", "https://js.stripe.com"],
      },
    },
  }),
);

// Clerk proxy MUST be mounted before body parsers
app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());

// Stripe webhook MUST be mounted BEFORE express.json() so raw Buffer is preserved for signature verification
app.post(
  "/api/stripe/webhook",
  express.raw({ type: "application/json" }),
  async (req, res) => {
    const sigHeader = req.headers["stripe-signature"];
    if (!sigHeader) {
      return res.status(400).json({ error: "Missing stripe-signature header." });
    }
    const signature = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;

    try {
      const event = verifyStripeWebhookEvent(req.body as Buffer, signature);

      if (event.type === "checkout.session.completed") {
        const session = event.data.object;
        const orderId = Number(session.metadata?.orderId);
        if (Number.isInteger(orderId) && orderId > 0) {
          await markOrderPaidIdempotently({
            stripeEventId: event.id,
            eventType: event.type,
            orderId,
            stripePaymentIntentId:
              typeof session.payment_intent === "string"
                ? session.payment_intent
                : null,
            taxCentsOverride:
              typeof session.total_details?.amount_tax === "number"
                ? session.total_details.amount_tax
                : null,
          });
        }
      } else if (
        event.type === "checkout.session.expired" ||
        event.type === "checkout.session.async_payment_failed"
      ) {
        const session = event.data.object;
        const orderId = Number(session.metadata?.orderId);
        if (Number.isInteger(orderId) && orderId > 0) {
          await releaseOrderReservation(orderId, "cancelled");
        }
      }

      return res.status(200).json({ received: true });
    } catch (err) {
      req.log.warn({ err }, "Stripe webhook signature verification failed");
      return res.status(400).json({ error: "Webhook signature verification failed." });
    }
  },
);

app.use(cors({ credentials: true, origin: true }));
app.use(cookieParser());
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));
app.use(csrfOriginCheck);

// Resolve the publishable key from the incoming request host so the same
// server can serve multiple Clerk custom domains.
if (process.env.NODE_ENV !== "test") {
  app.use(
    clerkMiddleware((req) => ({
      publishableKey: publishableKeyFromHost(
        getClerkProxyHost(req) ?? "",
        process.env.CLERK_PUBLISHABLE_KEY,
      ),
    })),
  );
}

// Serve admin-uploaded validated product images
app.use(
  "/api/uploads",
  express.static(path.resolve(process.cwd(), "uploads"), {
    maxAge: "7d",
    fallthrough: false,
  }),
);

app.use("/api", router);

export default app;
