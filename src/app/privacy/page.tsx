import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, LegalSection } from "@/components/legal-page";

export const metadata: Metadata = { title: "Privacy policy | PingBack" };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy">
      <LegalSection heading="About PingBack">
        <p>
          PingBack is a non-commercial demo app that answers Instagram comments and messages for
          Sugarloom Bakes, a fictional bakery. No real orders are taken. Please do not send real
          personal details to the demo account.
        </p>
      </LegalSection>
      <LegalSection heading="What we collect">
        <p>When you comment on a Sugarloom Bakes post or send it a message, we may store:</p>
        <ul>
          <li>your Instagram username, name, and account ID</li>
          <li>the text and time of your comments and messages</li>
          <li>
            details you choose to share, such as a phone number, email, area, or cake preference
          </li>
        </ul>
        <p>We never ask for passwords or payment details.</p>
      </LegalSection>
      <LegalSection heading="How we use it">
        <p>
          We use this information only to reply to you, to keep a record of your enquiry, and to
          let a person take over the chat. We do not sell it or use it for advertising.
        </p>
      </LegalSection>
      <LegalSection heading="Services that process it">
        <ul>
          <li>Meta delivers comments and messages.</li>
          <li>
            Google Gemini writes automatic replies. On the free tier, Google may use message
            content to improve its products.
          </li>
          <li>Supabase stores the data, and Vercel hosts the app.</li>
          <li>
            Resend emails alerts to the account owner. They may include your username, but not
            your phone number or message text.
          </li>
        </ul>
      </LegalSection>
      <LegalSection heading="How long we keep it">
        <p>
          Raw event records are deleted after 14 days. Chats and enquiries are kept until the
          account owner deletes them or you ask us to.
        </p>
      </LegalSection>
      <LegalSection heading="Deleting your data">
        <p>
          See the <Link href="/data-deletion">data deletion page</Link> for how to ask.
        </p>
      </LegalSection>
      <LegalSection heading="Contact">
        <p>
          Send a message to{" "}
          <a href="https://www.instagram.com/sugarloom_.bakes/">@sugarloom_.bakes</a> on Instagram.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
