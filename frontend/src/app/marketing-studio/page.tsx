'use client';

import { useMemo, useState } from "react";
import styles from "./studio.module.css";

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
  const [notice, setNotice] = useState("Local prototype — drafts remain in this browser session only.");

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
    <div className={styles.shell}>
      <aside className={styles.sidebar}>
        <div className={styles.brand}>
          <span className={styles.brandMark}>C</span>
          <span><strong>CLARIOFT</strong><small>MARKETING STUDIO</small></span>
        </div>
        <div className={styles.workspaceLabel}>WORKSPACE</div>
        <nav className={styles.sideNav} aria-label="Marketing workspace">
          <a className={styles.activeNav} href="#overview"><span>▦</span> Overview</a>
          <a href="#editor"><span>✎</span> Content studio</a>
          <a href="#library"><span>▤</span> Content library</a>
          <a href="#channels"><span>◎</span> Social channels</a>
          <a href="#workflow"><span>◷</span> Publishing activity</a>
        </nav>
        <div className={styles.sidebarBottom}>
          <span className={styles.secureDot} />
          <div><strong>Safe preview mode</strong><small>No posts are sent to social media.</small></div>
        </div>
      </aside>

      <main className={styles.main} id="overview">
        <header className={styles.topbar}>
          <div><span className={styles.breadcrumb}>Clarioft / Workspace /</span><strong>Marketing Studio</strong></div>
          <div className={styles.topbarRight}><span className={styles.modePill}>LOCAL PREVIEW</span><span className={styles.avatar}>C</span></div>
        </header>

        <div className={styles.content}>
          <section className={styles.welcome}>
            <div>
              <span className={styles.eyebrow}>YOUR BRAND, ONE WORKSPACE</span>
              <h1>Marketing, made <em>intentional.</em></h1>
              <p>Plan campaigns, shape platform-ready content and review every post before it goes live.</p>
            </div>
            <button className={styles.primaryButton} onClick={createDraft}>＋ Create a post</button>
          </section>

          <div className={styles.notice}><span>i</span><p>{notice}</p></div>

          <section className={styles.stats} aria-label="Content summary">
            <article><span className={styles.statIcon}>▤</span><div><small>CONTENT ITEMS</small><strong>{posts.length.toString().padStart(2, "0")}</strong><span>In this workspace</span></div></article>
            <article><span className={styles.statIcon}>✎</span><div><small>DRAFTS</small><strong>{draftCount.toString().padStart(2, "0")}</strong><span>Awaiting review</span></div></article>
            <article><span className={styles.statIcon}>✓</span><div><small>APPROVED</small><strong>{approvedCount.toString().padStart(2, "0")}</strong><span>Ready for next step</span></div></article>
            <article><span className={styles.statIcon}>◎</span><div><small>CONNECTED CHANNELS</small><strong>00</strong><span>Connectors not configured</span></div></article>
          </section>

          <section className={styles.workspaceGrid} id="editor">
            <div className={styles.editorPanel}>
              <div className={styles.panelHeading}><div><span className={styles.eyebrow}>CONTENT WORKBENCH</span><h2>Post editor</h2></div><span className={styles.draftBadge}>{selectedPost.status}</span></div>
              <label className={styles.fieldLabel}>POST TITLE<input value={selectedPost.title} onChange={(event) => updateSelected({ title: event.target.value })} placeholder="Give this post a working title" /></label>
              <label className={styles.fieldLabel}>CAMPAIGN<input value={selectedPost.campaign} onChange={(event) => updateSelected({ campaign: event.target.value })} placeholder="e.g. Brand awareness — December" /></label>
              <div className={styles.fieldLabel}>PUBLISH TO <span className={styles.fieldHint}>Choose the channels this content is intended for.</span></div>
              <div className={styles.platforms} id="channels">
                {platforms.map((platform) => (
                  <button type="button" key={platform} onClick={() => togglePlatform(platform)} className={selectedPost.platforms.includes(platform) ? styles.platformSelected : styles.platformButton} aria-pressed={selectedPost.platforms.includes(platform)}>
                    <span>{platformInitial(platform)}</span>{platform}
                    <small>{selectedPost.platforms.includes(platform) ? "Selected" : "Select"}</small>
                  </button>
                ))}
              </div>
              <label className={styles.fieldLabel}>CAPTION<textarea value={selectedPost.caption} onChange={(event) => updateSelected({ caption: event.target.value })} rows={9} placeholder="Write a useful, honest message for your audience..." /></label>
              <div className={styles.editorFooter}><span>{selectedPost.caption.length} characters · edits return approved posts to draft</span><button className={styles.secondaryButton} onClick={() => setNotice("Draft is kept in this browser session. Persistent storage will be added with the secured backend.")}>Keep in session</button></div>
              <div className={styles.approvalRow}><div><strong>Review before publishing</strong><small>Approval records your review only. It does not publish the post.</small></div><button className={styles.approveButton} onClick={approveSelected}>✓ Approve content</button></div>
            </div>

            <aside className={styles.previewColumn}>
              <div className={styles.previewPanel}>
                <div className={styles.panelHeading}><div><span className={styles.eyebrow}>LIVE PREVIEW</span><h2>Social post</h2></div><span className={styles.previewDots}>•••</span></div>
                <div className={styles.socialCard}>
                  <div className={styles.socialHeader}><span className={styles.socialAvatar}>C</span><div><strong>Clarioft Technologies</strong><small>Preview · {selectedPost.platforms[0] ?? "No channel selected"}</small></div><span className={styles.previewDots}>•••</span></div>
                  <p className={styles.previewCaption}>{selectedPost.caption || "Your post caption will appear here as you write it."}</p>
                  <div className={styles.previewVisual}><span className={styles.visualMark}>C</span><strong>SIMPLIFYING BUSINESS<br />THROUGH TECHNOLOGY</strong><small>Practical systems. Clearer workflows.</small></div>
                  <div className={styles.socialActions}><span>♡ Like</span><span>◯ Comment</span><span>↗ Share</span></div>
                </div>
                <p className={styles.previewFootnote}>Illustrative preview only. Final appearance varies by platform.</p>
              </div>

              <div className={styles.workflowPanel} id="workflow"><span className={styles.eyebrow}>PUBLISHING SAFEGUARD</span><h3>Nothing goes live without you.</h3><p>Social publishing is intentionally switched off until official account authorization, backend token protection and server-side approval checks are in place.</p><div className={styles.disabledPublish}><span>↗</span> Publishing not connected</div></div>
            </aside>
          </section>

          <section className={styles.libraryPanel} id="library">
            <div className={styles.panelHeading}><div><span className={styles.eyebrow}>YOUR CONTENT</span><h2>Draft library</h2></div><span className={styles.libraryCount}>{posts.length} items</span></div>
            <div className={styles.postList}>
              {posts.map((post) => (
                <button type="button" key={post.id} className={post.id === selectedId ? styles.postRowActive : styles.postRow} onClick={() => setSelectedId(post.id)}>
                  <span className={styles.postType}>Aa</span><span className={styles.postInfo}><strong>{post.title || "Untitled post"}</strong><small>{post.campaign || "Unassigned campaign"} · {post.platforms.join(", ") || "No channels"}</small></span><span className={post.status === "Approved" ? styles.approvedStatus : styles.draftStatus}>{post.status}</span><span className={styles.rowArrow}>↗</span>
                </button>
              ))}
            </div>
          </section>
          <footer className={styles.footer}><span>CLARIOFT TECHNOLOGIES</span><span>MARKETING STUDIO · FOUNDATION BUILD</span></footer>
        </div>
      </main>
    </div>
  );
}
