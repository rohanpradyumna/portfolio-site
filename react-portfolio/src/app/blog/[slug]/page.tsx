import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { marked } from "marked";
import { SiteMenu } from "@/components/menu";
import { WorkLinks } from "@/components/work/WorkLinks";
import { LINKS } from "@/data/links";
import { formatDate, getPost, getPostList, getPostSlugs, nextPost } from "@/lib/posts";
import ReadAloud from "./ReadAloud";
import "./post.css";

const KNOWN_TAGS = new Set(["ai", "startups", "philosophy", "life"]);

export async function generateStaticParams() {
  const slugs = await getPostSlugs();
  return slugs.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPost(slug);
  if (!post) return {};

  const title = `${post.meta.title} · Rohan Pradyumna`;
  const description = post.meta.excerpt || "A note from Rohan Pradyumna.";
  const url = `/blog/${slug}`;

  // og:image / twitter:image are supplied by the colocated opengraph-image.tsx,
  // so we deliberately omit `images` here to let the generated card take over.
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "article",
      title,
      description,
      url,
      siteName: "Rohan Pradyumna",
      publishedTime: post.meta.date || undefined,
      authors: ["Rohan Pradyumna"],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export default async function BlogPostPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const post = await getPost(slug);
  if (!post) notFound();

  const next = nextPost(await getPostList(), slug);
  const html = (await marked.parse(post.body, { gfm: true, breaks: true }))
    // Long code slides sideways in its own box, so the keyboard has to be able to reach it.
    .replaceAll("<pre>", '<pre tabindex="0">');
  const words = post.body
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\]\([^)]*\)/g, " ")
    .split(/\s+/)
    .filter((w) => /\w/.test(w)).length;
  // ~150 wpm: a typical speech-synthesis pace, slowed slightly by ReadAloud's rate.
  const listenMinutes = Math.max(1, Math.round(words / 150));

  return (
    <>
      <div className="postBoard" />

      <div className="postBrand">
        <a href="/" aria-label="rohan, back home">
          <span className="name">rohan</span>
          <span className="dot" aria-hidden="true" />
        </a>
        <span className="sub">writing</span>
      </div>
      <SiteMenu pinned />

      <div className="postScroll">
      <WorkLinks className="postWorkLinks" />
      <article className="postContentWrap">
        <a href="/blog.html" className="backLink">
          all posts
        </a>

        <header className="postHeader">
          {post.meta.tags.length > 0 && (
            <div className="postTags">
              {post.meta.tags.map((tag) => (
                <span
                  key={tag}
                  className={`postTag ${KNOWN_TAGS.has(tag) ? tag : ""}`}
                >
                  {tag}
                </span>
              ))}
            </div>
          )}
          <h1 className="postTitle">{post.meta.title}</h1>
          <div className="postMeta">{formatDate(post.meta.date)}</div>
          <ReadAloud minutes={listenMinutes} />
        </header>

        <div
          className="postBody"
          dangerouslySetInnerHTML={{ __html: html }}
        />

        <footer className="postEnd">
          {next && (
            <Link href={`/blog/${next.slug}`} className="postNext">
              <span className="postNextLine">Next post</span>
              <span className="postNextTitle">
                {next.title} <span aria-hidden="true">→</span>
              </span>
            </Link>
          )}
          <a href={LINKS.email} className="postEmail">
            Email me
          </a>
        </footer>
      </article>
      </div>
    </>
  );
}
