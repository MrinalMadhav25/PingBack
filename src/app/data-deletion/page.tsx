import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, LegalSection } from "@/components/legal-page";

export const metadata: Metadata = { title: "Data deletion | PingBack" };

export default function DataDeletionPage() {
  return (
    <LegalPage title="Delete your data">
      <LegalSection heading="How to ask">
        <ol>
          <li>
            Open <a href="https://www.instagram.com/sugarloom_.bakes/">@sugarloom_.bakes</a> on
            Instagram, using the account you contacted us from.
          </li>
          <li>Send the message: Delete my data</li>
        </ol>
      </LegalSection>
      <LegalSection heading="What happens next">
        <p>
          A person handles each request. We delete your chat, enquiry details, stored comments, and
          username from PingBack, and confirm in the same chat. We aim to finish within 7 days.
        </p>
        <p>
          This does not remove comments or messages from Instagram itself. You can delete those in
          the Instagram app.
        </p>
      </LegalSection>
      <LegalSection heading="More information">
        <p>
          Read the <Link href="/privacy">privacy policy</Link>.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
