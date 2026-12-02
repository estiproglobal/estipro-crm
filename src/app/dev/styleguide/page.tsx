import { notFound } from "next/navigation";
import { StyleGuide } from "./StyleGuide";
// The style guide is a tool for building the CRM. Netlify builds the live site, so it is not
// published there (QA item 40). Local builds and the tests keep it.
export const metadata = { robots: { index: false, follow: false } };
export default function Page() {
  if (process.env.NETLIFY) notFound();
  return <StyleGuide />;
}
