/**
 * Hands a report's link to the phone's share sheet (WhatsApp, messages, notes),
 * or copies it where there is none. "closed": the person closed the sheet.
 */
export async function shareLink(link: string, title: string): Promise<"shared" | "copied" | "closed" | "failed"> {
  if (navigator.share) {
    try {
      await navigator.share({ title, text: title, url: link });
      return "shared";
    } catch {
      return "closed";
    }
  }
  try {
    await navigator.clipboard.writeText(link);
    return "copied";
  } catch {
    return "failed";
  }
}
