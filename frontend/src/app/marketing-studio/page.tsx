'use client';

import { useEffect, useMemo, useState } from "react";


type Platform = "Facebook" | "Instagram" | "LinkedIn" | "TikTok";
type Status = "Draft" | "Approved";

type StudioPost = {
  id: string;
  title: string;
  campaign: string;
  caption: string;
  platforms: Platform[];
  status: Status;
  updatedAt: string;
};

const platforms: Platform[] = ["Facebook", "Instagram", "LinkedIn", "TikTok"];
const STORAGE_KEY = "clarioft-marketing-studio-drafts-v1";

function isStoredPost(value: unknown): value is StudioPost {
  if (!value || typeof value !== "object") return false;
  const post = value as Record<string, unknown>;
  return (
    typeof post.id === "string" &&
    typeof post.title === "string" &&
    typeof post.campaign === "string" &&
    typeof post.caption === "string" &&
    Array.isArray(post.platforms) &&
    post.platforms.every((item) => platforms.includes(item as Platform)) &&
    (post.status === "Draft" || post.status === "Approved") &&
    typeof post.updatedAt === "string"
  );
}

const starterPost: StudioPost = {
  id: "welcome-post",
  title: "A clearer way to run your business",
  campaign: "Clarioft introduction",
  caption:
    "Growing businesses deserve systems that make everyday work clearer. Clarioft Technologies builds practical business software, connected workflows and digital tools around the way organisations operate.\n\nHave a process you would like to improve? Let's start a conversation.\n\n#Clarioft #BusinessTechnology #KenyanBusiness",
  platforms: ["Facebook", "Instagram", "LinkedIn"],
  status: "Draft",
  updatedAt: new Date().toISOString(),
};

function platformInitial(platform: Platform) {
  return platform === "LinkedIn" ? "in" : platform === "Instagram" ? "◎" : platform === "TikTok" ? "♪" : "f";
}

export default function MarketingStudioPage() {
  const [posts, setPosts] = useState<StudioPost[]>([starterPost]);
  const [selectedId, setSelectedId] = useState(starterPost.id);
  const [hydrated, setHydrated] = useState(false);
  const [notice, setNotice] = useState("Drafts save automatically on this device.");

  useEffect(() => {
    const restoreTimer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed: unknown = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0 && parsed.every(isStoredPost)) {
            setPosts(parsed);
            setSelectedId(parsed[0].id);
            setNotice("Your drafts were restored from this browser.");
          }
        }
      } catch {
        setNotice("Saved drafts could not be read. A fresh local workspace is available.");
      } finally {
        setHydrated(true);
      }
    }, 0);
    return () => window.clearTimeout(restoreTimer);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(posts));
    } catch {
      // Keep the editor usable if browser storage is unavailable or full.
    }
  }, [posts, hydrated]);

  const selectedPost = useMemo(
    () => posts.find((post) => post.id === selectedId) ?? posts[0],
    [posts, selectedId],
  );

  const approvedCount = posts.filter((post) => post.status === "Approved").length;
  const draftCount = posts.length - approvedCount;

  function updateSelected(changes: Partial<StudioPost>) {
    if (!selectedPost) return;
    setPosts((current) =>
      current.map((post) =>
        post.id === selectedPost.id
          ? {
              ...post,
              ...changes,
              status: changes.status ?? "Draft",
              updatedAt: new Date().toISOString(),
            }
          : post,
      ),
    );
  }

  function createDraft() {
    const post: StudioPost = {
      id: window.crypto.randomUUID(),
      title: "Untitled social post",
      campaign: "New campaign",
      caption: "",
      platforms: ["Facebook"],
      status: "Draft",
      updatedAt: new Date().toISOString(),
    };
    setPosts((current) => [post, ...current]);
    setSelectedId(post.id);
    setNotice("New draft created. Add your message and choose its channels.");
  }

  function approveSelected() {
    if (!selectedPost || !selectedPost.caption.trim() || !selectedPost.platforms.length) {
      setNotice("Add a caption and select at least one platform before approval.");
      return;
    }
    setPosts((current) =>
      current.map((post) =>
        post.id === selectedPost.id
          ? { ...post, status: "Approved", updatedAt: new Date().toISOString() }
          : post,
      ),
    );
    setNotice("Approved in this local prototype. Publishing remains disabled until secure account connections are implemented.");
  }

  function togglePlatform(platform: Platform) {
    if (!selectedPost) return;
    const next = selectedPost.platforms.includes(platform)
      ? selectedPost.platforms.filter((item) => item !== platform)
      : [...selectedPost.platforms, platform];
    updateSelected({ platforms: next });
  }

  if (!selectedPost) return null;

  return (
    <div className={"shell"}>
      <aside className={"sidebar"}>
        <div className={"brand"}>
          <span className={"brandMark"}>C</span>
          <span><strong>CLARIOFT</strong><small>MARKETING STUDIO</small></span>
        </div>
        <div className={"workspaceLabel"}>WORKSPACE</div>
        <nav className={"sideNav"} aria-label="Marketing workspace">
          <a className={"activeNav"} href="#overview"><span>▦</span> Overview</a>
          <a href="#editor"><span>✎</span> Content studio</a>
          <a href="#library"><span>▤</span> Content library</a>
          <a href="#channels"><span>◎</span> Social channels</a>
          <a href="#workflow"><span>◷</span> Publishing activity</a>
        </nav>
        <div className={"sidebarBottom"}>
          <span className={"secureDot"} />
          <div><strong>Safe preview mode</strong><small>Drafts stay in this browser. No posts are published.</small></div>
        </div>
      </aside>

      <main className={"main"} id="overview">
        <header className={"topbar"}>
          <div><span className={"breadcrumb"}>Clarioft / Workspace /</span><strong>Marketing Studio</strong></div>
          <div className={"topbarRight"}><span className={"modePill"}>LOCAL AUTOSAVE</span><span className={"avatar"}>C</span></div>
        </header>

        <div className={"content"}>
          <section className={"welcome"}>
            <div>
              <span className={"eyebrow"}>YOUR BRAND, ONE WORKSPACE</span>
              <h1>Marketing, made <em>intentional.</em></h1>
              <p>Plan campaigns, shape platform-ready content and review every post before it goes live.</p>
            </div>
            <button className={"primaryButton"} onClick={createDraft}>＋ Create a post</button>
          </section>

          <div className={"notice"}><span>i</span><p>{notice}</p></div>

          <section className={"stats"} aria-label="Content summary">
            <article><span className={"statIcon"}>▤</span><div><small>CONTENT ITEMS</small><strong>{posts.length.toString().padStart(2, "0")}</strong><span>In this workspace</span></div></article>
            <article><span className={"statIcon"}>✎</span><div><small>DRAFTS</small><strong>{draftCount.toString().padStart(2, "0")}</strong><span>Awaiting review</span></div></article>
            <article><span className={"statIcon"}>✓</span><div><small>APPROVED</small><strong>{approvedCount.toString().padStart(2, "0")}</strong><span>Ready for next step</span></div></article>
            <article><span className={"statIcon"}>◎</span><div><small>CONNECTED CHANNELS</small><strong>00</strong><span>Connectors not configured</span></div></article>
          </section>

          <section className={"workspaceGrid"} id="editor">
            <div className={"editorPanel"}>
              <div className={"panelHeading"}><div><span className={"eyebrow"}>CONTENT WORKBENCH</span><h2>Post editor</h2></div><span className={"draftBadge"}>{selectedPost.status}</span></div>
              <label className={"fieldLabel"}>POST TITLE<input value={selectedPost.title} onChange={(event) => updateSelected({ title: event.target.value })} placeholder="Give this post a working title" /></label>
              <label className={"fieldLabel"}>CAMPAIGN<input value={selectedPost.campaign} onChange={(event) => updateSelected({ campaign: event.target.value })} placeholder="e.g. Brand awareness — December" /></label>
              <div className={"fieldLabel"}>PUBLISH TO <span className={"fieldHint"}>Choose the channels this content is intended for.</span></div>
              <div className={"platforms"} id="channels">
                {platforms.map((platform) => (
                  <button type="button" key={platform} onClick={() => togglePlatform(platform)} className={selectedPost.platforms.includes(platform) ? "platformSelected" : "platformButton"} aria-pressed={selectedPost.platforms.includes(platform)}>
                    <span>{platformInitial(platform)}</span>{platform}
                    <small>{selectedPost.platforms.includes(platform) ? "Selected" : "Select"}</small>
                  </button>
                ))}
              </div>
              <label className={"fieldLabel"}>CAPTION<textarea value={selectedPost.caption} onChange={(event) => updateSelected({ caption: event.target.value })} rows={9} placeholder="Write a useful, honest message for your audience..." /></label>
              <div className={"editorFooter"}><span>{selectedPost.caption.length} characters · edits return approved posts to draft</span><button className={"secondaryButton"} onClick={() => setNotice("Drafts are saved automatically on this device. Server sync is not enabled yet.")}>Saved locally</button></div>
              <div className={"approvalRow"}><div><strong>Review before publishing</strong><small>Approval records your review only. It does not publish the post.</small></div><button className={"approveButton"} onClick={approveSelected}>✓ Approve content</button></div>
            </div>

            <aside className={"previewColumn"}>
              <div className={"previewPanel"}>
                <div className={"panelHeading"}><div><span className={"eyebrow"}>LIVE PREVIEW</span><h2>Social post</h2></div><span className={"previewDots"}>•••</span></div>
                <div className={"socialCard"}>
                  <div className={"socialHeader"}><span className={"socialAvatar"}>C</span><div><strong>Clarioft Technologies</strong><small>Preview · {selectedPost.platforms[0] ?? "No channel selected"}</small></div><span className={"previewDots"}>•••</span></div>
                  <p className={"previewCaption"}>{selectedPost.caption || "Your post caption will appear here as you write it."}</p>
                  <div className={"previewVisual"}><span className={"visualMark"}>C</span><strong>SIMPLIFYING BUSINESS<br />THROUGH TECHNOLOGY</strong><small>Practical systems. Clearer workflows.</small></div>
                  <div className={"socialActions"}><span>♡ Like</span><span>◯ Comment</span><span>↗ Share</span></div>
                </div>
                <p className={"previewFootnote"}>Illustrative preview only. Final appearance varies by platform.</p>
              </div>

              <div className={"workflowPanel"} id="workflow"><span className={"eyebrow"}>PUBLISHING SAFEGUARD</span><h3>Nothing goes live without you.</h3><p>Social publishing is intentionally switched off until official account authorization, backend token protection and server-side approval checks are in place.</p><div className={"disabledPublish"}><span>↗</span> Publishing not connected</div></div>
            </aside>
          </section>

          <section className={"libraryPanel"} id="library">
            <div className={"panelHeading"}><div><span className={"eyebrow"}>YOUR CONTENT</span><h2>Draft library</h2></div><span className={"libraryCount"}>{posts.length} items</span></div>
            <div className={"postList"}>
              {posts.map((post) => (
                <button type="button" key={post.id} className={post.id === selectedId ? "postRowActive" : "postRow"} onClick={() => setSelectedId(post.id)}>
                  <span className={"postType"}>Aa</span><span className={"postInfo"}><strong>{post.title || "Untitled post"}</strong><small>{post.campaign || "Unassigned campaign"} · {post.platforms.join(", ") || "No channels"}</small></span><span className={post.status === "Approved" ? "approvedStatus" : "draftStatus"}>{post.status}</span><span className={"rowArrow"}>↗</span>
                </button>
              ))}
            </div>
          </section>
          <footer className={"footer"}><span>CLARIOFT TECHNOLOGIES</span><span>MARKETING STUDIO · FOUNDATION BUILD</span></footer>
        </div>
      </main>
    </div>
  );
}
