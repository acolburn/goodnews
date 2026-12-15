const GUARDIAN_SEARCH_URL = "https://content.guardianapis.com/search";
// Quoted phrase: Guardian's q treats unquoted words as OR, which would match
// almost every article ("the", "of") instead of this specific series.
const GUARDIAN_QUERY = '"The Kindness of Strangers"';

// Returns items in the same shape as the rss2json feeds consumed by the app.
export async function handler() {
  const apiKey = process.env.GUARDIAN_API_KEY;

  if (!apiKey) {
    return {
      statusCode: 500,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ error: "GUARDIAN_API_KEY is not configured" }),
    };
  }

  const params = new URLSearchParams({
    q: GUARDIAN_QUERY,
    "api-key": apiKey,
    "show-fields": "trailText,thumbnail",
    "order-by": "newest",
    "page-size": "7",
  });

  try {
    const response = await fetch(`${GUARDIAN_SEARCH_URL}?${params}`, {
      headers: { Accept: "application/json" },
    });

    if (!response.ok) {
      return {
        statusCode: 502,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          error: `Guardian request failed: ${response.status}`,
        }),
      };
    }

    const data = await response.json();
    const results = data?.response?.results ?? [];

    const items = results.map((result) => ({
      title: result.webTitle || "",
      link: result.webUrl || "",
      description: result.fields?.trailText || "",
      pubDate: result.webPublicationDate || "",
      thumbnail: result.fields?.thumbnail || "",
      categories: result.sectionName ? [result.sectionName] : [],
    }));

    return {
      statusCode: 200,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "public, max-age=900, s-maxage=1800",
      },
      body: JSON.stringify({ status: "ok", items }),
    };
  } catch {
    return {
      statusCode: 500,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ error: "Failed to fetch Guardian feed" }),
    };
  }
}
