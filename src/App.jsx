import { useState, useEffect } from "react";
import axios from "axios";
import DOMPurify from "dompurify";
import Header from "./Header";

const FEED_URLS = [
  "https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fwww.sunnyskyz.com%2Frss%2F",
  "https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fwww.positive.news%2Ffeed%2F",
  "https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fwww.goodnewsnetwork.org%2Fcategory%2Fnews%2Ffeed",
  "https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fwww.optimistdaily.com%2Ffeed%2F",
  "/.netlify/functions/guardian-feed",
];

const previewImageCache = new Map();
const extractImageFromHtml = (html) => {
  if (!html) return "";
  const match = html.match(/<img[^>]+src=["']([^"']+)["']/i);
  return match?.[1] || "";
};

const getArticleImageFromNetlify = async (url) => {
  try {
    const response = await axios.get("/.netlify/functions/article-image", {
      params: { url },
    });

    return response.data?.image || "";
  } catch {
    return "";
  }
};

// Decode HTML entities in a string.
// Some feeds turn the leading ampersand into "and", such as andquot;.

const decodeHtmlEntities = (text = "") => {
  if (!text) return "";

  const repairedText = text
    .replace(/â€œ|â€�/g, '"')
    .replace(/â€™/g, "'");
  const textarea = document.createElement("textarea");
  textarea.innerHTML = repairedText.replace(
    /and(#(?:x[0-9a-f]+|\d+)|[a-z]+);/gi,
    "&$1;",
  );

  return textarea.value;
};

const getPreviewImage = async (url, options = {}) => {
  const { descriptionHtml = "", thumbnail = "" } = options;
  try {
    if (previewImageCache.has(url)) {
      return previewImageCache.get(url);
    }

    const host = new URL(url).hostname;
    const fallbackImage = thumbnail || extractImageFromHtml(descriptionHtml);

    if (
      host.includes("goodnewsnetwork.org") ||
      host.includes("positive.news")
    ) {
      const articleImage = await getArticleImageFromNetlify(url);
      if (articleImage) {
        previewImageCache.set(url, articleImage);
        return articleImage;
      }
    }

    if (host.includes("optimistdaily.com") && fallbackImage) {
      previewImageCache.set(url, fallbackImage);
      return fallbackImage;
    }

    const previewResponse = await axios.get("https://api.microlink.io/", {
      params: { url },
    });

    const image = previewResponse.data?.data?.image?.url || fallbackImage;
    previewImageCache.set(url, image);
    return image;
  } catch (error) {
    if (thumbnail || descriptionHtml) {
      const image = thumbnail || extractImageFromHtml(descriptionHtml);
      previewImageCache.set(url, image);
      return image;
    }
    console.error("Failed to fetch preview image:", error);
    return "";
  }
};

const getFirstParagraph = (rawDescription) => {
  // Remove img tags from the description to avoid including images in the preview
  const cleanDescription = DOMPurify.sanitize(rawDescription, {
    FORBID_TAGS: ["img"],
  });
  // Parse the sanitized HTML and extract the first paragraph
  const doc = new DOMParser().parseFromString(cleanDescription, "text/html");
  const firstParagraph = doc.querySelector("p");
  return firstParagraph ? firstParagraph.innerHTML : cleanDescription;
};

const getPublishedTimestamp = (item = {}) => {
  const rawDate =
    item.isoDate ||
    item.pubDate ||
    item.published ||
    item.date ||
    item.created ||
    item.updated ||
    "";

  const parsed = Date.parse(rawDate);
  return Number.isNaN(parsed) ? 0 : parsed;
};

function SkeletonCard() {
  return (
    <div className="overflow-hidden rounded-3xl border border-white/80 bg-white/86 shadow-[0_14px_36px_rgba(15,23,42,0.09)] backdrop-blur">
      <div className="aspect-16/10 animate-pulse bg-slate-200" />
      <div className="space-y-5 p-7 sm:p-8">
        <div className="flex items-center justify-between gap-3">
          <div className="h-5 w-20 animate-pulse rounded-full bg-slate-200" />
          <div className="h-4 w-10 animate-pulse rounded bg-slate-200" />
        </div>
        <div className="space-y-2">
          <div className="h-7 w-11/12 animate-pulse rounded bg-slate-200" />
          <div className="h-7 w-2/3 animate-pulse rounded bg-slate-200" />
        </div>
        <div className="space-y-2">
          <div className="h-4 w-full animate-pulse rounded bg-slate-200" />
          <div className="h-4 w-full animate-pulse rounded bg-slate-200" />
          <div className="h-4 w-1/2 animate-pulse rounded bg-slate-200" />
        </div>
        <div className="h-4 w-24 animate-pulse rounded bg-slate-200" />
      </div>
    </div>
  );
}

function App() {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    const feedUrls = FEED_URLS;

    async function fetchPosts() {
      try {
        const normalizedFeedUrls = feedUrls.map((url) => url.trim());

        const feedResponses = await Promise.allSettled(
          normalizedFeedUrls.map((url) =>
            axios.get(url, { signal: controller.signal }),
          ),
        );

        const feedItems = feedResponses
          .filter((result) => result.status === "fulfilled")
          .flatMap((result) => (result.value.data?.items ?? []).slice(0, 7))
          .map((item) => ({ ...item, _publishedAt: getPublishedTimestamp(item) }))
          .sort((a, b) => b._publishedAt - a._publishedAt)
          .slice(0, 28); // Up to 7 posts per feed

        // Render quickly with feed-provided images, then upgrade in the background.
        const articleCards = feedItems.map((item) => {
          const rawDescription = item.description || "";
          const fallbackImage = item.thumbnail || extractImageFromHtml(rawDescription);

          return {
            category: item.categories?.[0] ?? "News",
            title: decodeHtmlEntities(item.title),
            description: getFirstParagraph(rawDescription),
            link: item.link,
            image: fallbackImage,
          };
        });

        setPosts(articleCards);
        setLoading(false);

        feedItems.forEach(async (item) => {
          const rawDescription = item.description || "";
          const previewImage = await getPreviewImage(item.link, {
            descriptionHtml: rawDescription,
            thumbnail: item.thumbnail,
          });

          if (!previewImage || controller.signal.aborted) return;

          setPosts((previousPosts) =>
            previousPosts.map((post) =>
              post.link === item.link && post.image !== previewImage
                ? { ...post, image: previewImage }
                : post,
            ),
          );
        });
      } catch (err) {
        // Ignore the error if the request was cancelled
        if (axios.isCancel(err) || err.name === "CanceledError") return; // request was cancelled
        // Log other errors to the console for debugging
        console.error("Failed to fetch posts:", err);
        setLoading(false);
      }
    }

    fetchPosts();

    // Cleanup function to cancel the request if the component unmounts
    // This prevents memory leaks and avoids setting state on an unmounted component
    return () => {
      controller.abort();
    };
  }, []);

  return (
    <main className="relative mx-auto min-h-screen max-w-6xl px-5 pb-20 sm:px-8 lg:px-10">
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-80 bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.7),transparent_65%)]" />
      <Header />
      <section className="grid gap-7 lg:grid-cols-2">
        {loading && posts.length === 0
          ? Array.from({ length: 6 }, (_, i) => <SkeletonCard key={i} />)
          : null}
        {posts.map((post) => (
          <article
            className="group overflow-hidden rounded-3xl border border-white/80 bg-white/86 shadow-[0_14px_36px_rgba(15,23,42,0.09)] backdrop-blur transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_22px_50px_rgba(15,23,42,0.14)]"
            key={post.link}
          >
            <a href={post.link} className="block focus:outline-none">
              <div className="relative aspect-16/10 overflow-hidden bg-slate-200">
                {post.image ? (
                  <img
                    src={post.image}
                    alt={post.title}
                    className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                    loading="lazy"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src =
                        "https://via.placeholder.com/1200x750?text=No+Image";
                    }}
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-linear-to-br from-slate-100 via-amber-50 to-rose-50 text-sm font-medium text-slate-500">
                    No image available
                  </div>
                )}
                <div className="absolute inset-0 bg-linear-to-t from-slate-950/24 via-transparent to-transparent" />
              </div>

              <div className="space-y-5 p-7 sm:p-8">
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center rounded-full bg-sky-100 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-sky-900">
                    {post.category}
                  </span>
                  <span className="text-xs font-medium uppercase tracking-[0.22em] text-slate-400 transition group-hover:text-slate-600">
                    Read
                  </span>
                </div>

                <h3
                  className="text-balance text-[1.75rem] font-bold leading-[1.2] text-slate-950 transition group-hover:text-slate-800"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  {post.title}
                </h3>

                <p
                  className="text-pretty max-w-[58ch] text-[0.97rem] leading-7 text-slate-600 [&_p]:mb-4 [&_p:last-child]:mb-0"
                  dangerouslySetInnerHTML={{ __html: post.description }}
                />

                <div className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 transition group-hover:translate-x-0.5 group-hover:text-slate-950">
                  <span>Read article</span>
                  <span aria-hidden="true">→</span>
                </div>
              </div>
            </a>
          </article>
        ))}
      </section>
    </main>
  );
}

export default App;
