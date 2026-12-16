import { Link } from "wouter";
import { PageHead } from "@/components/layout";

type Doc = { eyebrow: string; title: string; updated: string; sections: [string, string][] };

const docs: Record<string, Doc> = {
  privacy: {
    eyebrow: "GDPR · Swiss FADP", title: "Privacy Policy", updated: "3 March 2025",
    sections: [
      ["Who we are", "NordicGoods ApS, Bredgade 34, 1260 Copenhagen K, Denmark is the controller of your personal data. Our Swiss representative under Art. 14 FADP is NordicGoods GmbH, Seefeldstrasse 112, 8008 Zürich. Data protection contact: privacy@nordicgoods.eu."],
      ["What we collect — and what we don't", "We practise data minimisation. For an order we process your name, email, shipping address and order contents. Payment card data is handled exclusively by Stripe and never touches our servers. We don't build advertising profiles."],
      ["Where data lives", "All application data is hosted in the EU (Frankfurt, Germany). Switzerland recognises the EU as providing adequate protection, so no additional transfer mechanism is needed for Swiss customers."],
      ["Legal bases", "Contract performance (Art. 6(1)(b) GDPR) for orders; legal obligation (Art. 6(1)(c)) for bookkeeping; consent (Art. 6(1)(a)) for analytics and marketing cookies, which you can withdraw at any time from the footer."],
      ["Retention", "Account data is kept until you delete your account. Invoices are retained for 5 years under the Danish Bookkeeping Act, in anonymised form where possible."],
      ["Your rights", "Access, rectification, erasure, restriction, portability and objection. Export and deletion are self-service in your account under Data & privacy. You may also complain to Datatilsynet (DK) or the FDPIC (CH)."],
    ],
  },
  terms: {
    eyebrow: "Conditions of sale", title: "Terms & Conditions", updated: "3 March 2025",
    sections: [
      ["Scope", "These terms apply to all purchases from nordicgoods.eu by consumers resident in the EU and Switzerland."],
      ["Prices", "Prices are shown in EUR or CHF and include the VAT applicable in your delivery country. Swiss orders ship Delivered Duty Paid — no import charges on arrival. Shipping costs are shown before payment."],
      ["Contract formation", "Your order is an offer. The contract is formed when we confirm payment by email."],
      ["Delivery", "We ship from Copenhagen within 2 working days. Estimated transit times are shown per country at checkout."],
      ["Warranty", "Statutory warranty rights apply (2 years EU; 2 years CH under Art. 210 CO). Natural variation in handmade ceramics, oak grain and linen weave is a characteristic, not a defect."],
      ["Governing law", "Danish law applies without depriving you of mandatory consumer protections of your country of residence. EU online dispute resolution: ec.europa.eu/consumers/odr."],
    ],
  },
  returns: {
    eyebrow: "14-day right of withdrawal", title: "Returns & Withdrawal", updated: "3 March 2025",
    sections: [
      ["Your right", "You may withdraw from the contract within 14 days without giving any reason. The period expires 14 days after you, or a third party you name, take physical possession of the goods. We extend this voluntarily to Swiss customers."],
      ["How to withdraw", "Send a clear statement to returns@nordicgoods.eu or by post to NordicGoods ApS, Bredgade 34, 1260 Copenhagen K. You may use the model form below, but it is not obligatory."],
      ["Refunds", "We refund all payments received, including standard delivery costs, within 14 days of receiving your withdrawal, using the same payment method. We may withhold the refund until the goods are back with us."],
      ["Returning goods", "Return within 14 days of withdrawal. We provide a prepaid label for EU and Swiss addresses. Furniture over 30 kg is collected by our carrier."],
      ["Model withdrawal form", "To NordicGoods ApS: I hereby give notice that I withdraw from my contract for the following goods — ordered on / received on — name — address — date."],
    ],
  },
  imprint: {
    eyebrow: "Company information", title: "Imprint", updated: "3 March 2025",
    sections: [
      ["Company", "NordicGoods ApS · Bredgade 34 · 1260 Copenhagen K · Denmark\nCVR 41872290 · EU VAT DK41872290"],
      ["Swiss branch", "NordicGoods GmbH · Seefeldstrasse 112 · 8008 Zürich\nUID CHE-412.887.093 MWST"],
      ["Management", "Ida Kjærsgaard, Mathias Brun"],
      ["Contact", "studio@nordicgoods.eu · +45 33 12 87 40 · Showroom open Wed–Sat, 11–17"],
      ["Responsible for content", "Ida Kjærsgaard, address as above."],
    ],
  },
};

export default function Legal({ doc }: { doc: keyof typeof docs }) {
  const d = docs[doc];
  return (
    <div>
      <PageHead eyebrow={d.eyebrow} title={d.title}><p className="text-xs font-mono text-muted-foreground">Last updated {d.updated}</p></PageHead>
      <div className="mx-auto max-w-[1400px] px-5 md:px-10 mt-12 grid md:grid-cols-12 gap-10">
        <aside className="md:col-span-3 md:sticky md:top-24 self-start space-y-2 text-sm">
          {Object.entries(docs).map(([k, v]) => <Link key={k} href={`/legal/${k}`} className={`block ${k === doc ? "text-primary" : "text-muted-foreground hover:text-foreground"}`}>{v.title}</Link>)}
        </aside>
        <article className="md:col-span-7 md:col-start-5 space-y-10">
          {d.sections.map(([h, b], i) => (
            <section key={h} className="grid grid-cols-[40px_1fr] gap-2 rise" style={{ animationDelay: `${i * 60}ms` }}>
              <span className="font-mono text-xs text-muted-foreground pt-2">§{i + 1}</span>
              <div><h2 className="font-display text-2xl">{h}</h2><p className="mt-3 text-foreground/80 leading-relaxed whitespace-pre-line">{b}</p></div>
            </section>
          ))}
        </article>
      </div>
    </div>
  );
}
