import express, { type Express } from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { errorHandler } from "./lib/http";

const app: Express = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(helmet());
app.use((_req,res,next)=>{ res.setHeader("Cache-Control","no-store"); next(); });
app.use((req,res,next)=>{
  if(process.env.NODE_ENV==="production"&&!req.secure) {res.status(400).json({error:"HTTPS is required."});return;}
  next();
});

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
app.use(express.json({limit:"64kb"}));
app.use(cookieParser());
app.use("/api/auth",rateLimit({windowMs:15*60*1000,limit:150,standardHeaders:"draft-8",legacyHeaders:false,message:{error:"Too many requests. Please try again later."}}));

app.use("/api", router);
app.use("/api",(_req,res)=>{res.status(404).json({error:"Not found."});});
app.use(errorHandler);

export default app;
