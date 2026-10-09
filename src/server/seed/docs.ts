// The 5 demo documents. The wording is load-bearing: relevance-calibration tests ask questions against these facts.
import { makeDocx, makePdf } from "./files";

/** Greedy word wrap so PDF lines fit the page. */
function wrap(text: string, width = 85): string[] {
  const lines: string[] = [];
  let cur = "";
  for (const w of text.split(" ")) {
    if (cur && (cur + " " + w).length > width) {
      lines.push(cur);
      cur = w;
    } else cur = cur ? `${cur} ${w}` : w;
  }
  return cur ? [...lines, cur] : lines;
}
// A blank line between paragraphs becomes a vertical gap in the PDF; extraction turns it into a paragraph break.
const page = (...paragraphs: string[]) => paragraphs.flatMap((p, i) => (i ? ["", ...wrap(p)] : wrap(p)));

export type DemoDoc = { collection: string; name: string; build: () => Buffer };

export const DEMO_DOCS: DemoDoc[] = [
  {
    collection: "Customer Support",
    name: "Refund Policy.pdf",
    build: () =>
      makePdf([
        page(
          "Northwind Outfitters Returns Handbook",
          "This document applies to all orders placed with Northwind Outfitters, online or in store.",
        ),
        page(
          "Physical products",
          "Customers may request a full refund within 30 days of delivery. Items must be unused and in original packaging. Refunds are issued to the original payment method within 5 business days after we receive the returned item.",
        ),
        page(
          "Digital products and gift cards",
          "Digital products such as e-books and software licenses can be refunded within 14 days of purchase if they have not been downloaded. Gift cards are not refundable.",
        ),
      ]),
  },
  {
    collection: "Customer Support",
    name: "Support FAQ.md",
    build: () =>
      Buffer.from(
        [
          "# Support FAQ",
          "",
          "## How long does standard shipping take?",
          "",
          "Standard shipping takes 3 to 5 business days. Express shipping is available at checkout for an additional fee.",
          "",
          "## How do I track my order?",
          "",
          "Once your order ships you will receive an email with a tracking link. You can also follow your order from the Orders page in your account.",
          "",
          "## When is support available?",
          "",
          "Support is available Monday to Friday, 9am to 6pm. Messages sent outside these hours are answered the next business day.",
          "",
        ].join("\n"),
      ),
  },
  {
    collection: "HR Policies",
    name: "Employee Handbook.docx",
    build: () =>
      makeDocx([
        "Employee Handbook",
        "Welcome to Northwind Outfitters. This handbook describes the policies that apply to all employees.",
        "Vacation",
        "Full-time employees receive 25 days of paid vacation per year. Vacation requests should be sent to your manager at least two weeks in advance.",
        "Remote work",
        "Employees may work remotely up to three days per week with manager approval.",
        "Expenses",
        "Expense claims must be submitted within 30 days with receipts. Claims without receipts are not reimbursed.",
      ]),
  },
  {
    collection: "Legal Contracts",
    name: "Master Services Agreement.pdf",
    build: () =>
      makePdf([
        page(
          "Master Services Agreement",
          "This Master Services Agreement is entered into between Northwind Outfitters and the Supplier.",
          "Term and termination",
          "Either party may terminate this agreement with 60 days written notice. Termination does not affect payment for services already delivered.",
        ),
        page(
          "Liability and confidentiality",
          "The liability of each party is capped at the fees paid in the preceding twelve months. Confidentiality obligations survive for three years after the agreement ends.",
        ),
      ]),
  },
  {
    collection: "Engineering",
    name: "Deployment Runbook.txt",
    build: () =>
      Buffer.from(
        [
          "Deployment Runbook",
          "",
          "Schedule",
          "Deployments happen on Tuesday and Thursday. Freeze changes the evening before a deployment window.",
          "",
          "Rollback",
          "Rollback: run the rollback script and notify the on-call engineer. Confirm the previous version is serving traffic before closing the incident.",
          "",
          "Incidents",
          "For incidents, page the on-call engineer through the incident channel. Record the timeline as you go.",
          "",
        ].join("\n"),
      ),
  },
];
