import type { Metadata } from "next";
import { BUSINESS_PATH } from "@/lib/business-leads";
import { Landing } from "./landing";

/*
  /business - a PUBLIC page (no login) for business owners: the door into the
  projects arena (the owner, 18/12: ״דף חיצוני ללא הזדהות עם שאלון הכרות לעסק
  (זה עבור זירת הפרויקטים שלנו)… מושך עם אנימציה והנפשה של קוד פתוח - קוד פתוח -
  פותחים לך דלת לחלום״). The mail she sends leads here; the page carries the
  mail's message and ends with the questionnaire from her Word file. The answers
  land in /admin/business-leads.
*/
const TITLE = "קוד פתוח - פותחים לך דלת לחלום | מערכת שמנהלת את העסק שלך";
const DESCRIPTION =
  "עמותת קוד פתוח תמצא עבורך את המתכנתת המתאימה ביותר מתוך קהילת המתכנתות, בליווי מקצועי של ארכיטקטיות מנוסות ובמחיר משתלם. בואי נבנה לך פתרון מושלם שמנהל את העסק וחוסך לך כסף, זמן וכוח אדם - פגישת היכרות ללא התחייבות.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: BUSINESS_PATH },
  openGraph: {
    type: "website",
    siteName: "קהילת קוד פתוח",
    locale: "he_IL",
    title: TITLE,
    description: DESCRIPTION,
    images: [{ url: "/business/intro-poster.png", width: 960, height: 540, alt: "קוד פתוח - פותחים לך דלת לחלום" }],
  },
};

export default function BusinessPage() {
  return <Landing />;
}
