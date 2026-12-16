import { db, emailNotificationsTable } from "@workspace/db";
import { logger } from "./logger";
import { hashPii } from "./security";

export type TransactionalEmailType = "confirmation" | "shipment" | "refund";

export async function sendOrderEmail(params: {
  orderId: number;
  orderNumber: string;
  recipientEmail: string | null;
  type: TransactionalEmailType;
  currency: string;
  totalCents: number;
  trackingNumber?: string | null;
  trackingCarrier?: string | null;
  refundAmountCents?: number;
}) {
  if (!params.recipientEmail) return;

  const recipientHash = hashPii(params.recipientEmail);
  const amountFormatted = `${params.currency} ${(params.totalCents / 100).toFixed(2)}`;

  let subject = `NordicGoods — Order ${params.orderNumber} Confirmed`;
  let textBody = `Thank you for your order ${params.orderNumber} (${amountFormatted}, incl. VAT). We are preparing your items for dispatch.`;

  if (params.type === "shipment") {
    subject = `NordicGoods — Order ${params.orderNumber} Shipped`;
    const tracking = params.trackingNumber
      ? ` Tracking: ${params.trackingCarrier ? `${params.trackingCarrier} ` : ""}${params.trackingNumber}.`
      : "";
    textBody = `Your NordicGoods order ${params.orderNumber} is on its way.${tracking}`;
  } else if (params.type === "refund") {
    const refundFormatted = `${params.currency} ${((params.refundAmountCents ?? params.totalCents) / 100).toFixed(2)}`;
    subject = `NordicGoods — Refund Issued for Order ${params.orderNumber}`;
    textBody = `A refund of ${refundFormatted} has been issued for order ${params.orderNumber}. Funds typically appear within 5-10 business days.`;
  }

  let status = "recorded";

  const resendKey = process.env.RESEND_API_KEY;
  if (resendKey) {
    try {
      const resp = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM ?? "NordicGoods <orders@nordicgoods.example>",
          to: [params.recipientEmail],
          subject,
          text: textBody,
        }),
      });
      status = resp.ok ? "sent" : "failed";
      if (!resp.ok) {
        logger.warn({ orderId: params.orderId, emailType: params.type, statusCode: resp.status }, "Transactional email delivery failed");
      }
    } catch {
      status = "failed";
      logger.warn({ orderId: params.orderId, emailType: params.type }, "Transactional email request errored");
    }
  }

  await db.insert(emailNotificationsTable).values({
    orderId: params.orderId,
    recipientHash,
    emailType: params.type,
    subject,
    status,
  });

  // Never log raw customer email (GDPR / Swiss FADP)
  logger.info({ orderId: params.orderId, emailType: params.type, recipientHash, status }, "Transactional email processed");
}
