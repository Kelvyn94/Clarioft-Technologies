'use client';

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";

type Platform = "Facebook" | "Instagram" | "LinkedIn" | "TikTok";
type Status = "draft" | "approved";
type ApiPost = {
  id: string;
  campaign_id: string | null;
  campaign_name: string | null;
  title: string;
  caption: string;
  platforms: Platform[];
  status: Status;
  revision: number;
  approved_revision: number | null;
  created_at: string;
  updated_at: string;
};
type StudioPost = {
  id: string;
  campaignId: string | null;
  title: string;
  campaign: string;
  caption: string;
  platforms: Platform[];
  status: Status;
  revision: number;
  updatedAt: string;
};
type AuthUser = { authenticated: boolean; email?: string | null };

const platforms: Platform[] = ["Facebook", "Instagram", "LinkedIn", "TikTok"];

function csrfToken() {
  if (typeof document === "undefined") return "";
  const item = document.cookie.split("; ").find((entry) => entry.startsWith("clarioft_marketing_csrf="));
  return item ? decodeURIComponent(item.split("=").slice(1).join("=")) : "";
}

async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body) headers.set("Content-Type", "application/json");
  if (options.method && options.method !== "GET") {
    const token = csrfToken();
    if (token) headers.set("X-CSRF-Token", token);
  }
  const response = await fetch(`/api/marketing${path}`, {
    ...options,
    headers,
    credentials: "same-origin",
    cache: "no-store",
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = typeof data.detail === "string" ? data.detail : `Request failed (${response.status}).`;
    throw new Error(message);
  }
  return data as T;
}

function fromApi(post: ApiPost): StudioPost {
  return {
    id: post.id,
    campaignId: post.campaign_id,
    title: post.title,
    campaign: post.campaign_name ?? "",
    caption: post.caption,
    platforms: post.platforms,
    status: post.status,
    revision: post.revision,
    updatedAt: post.updated_at,
  };
}

function platformInitial(platform: Platform) {
  return platform === "LinkedIn" ? "in" : platform === "Instagram" ? "◎" : platform === "TikTok" ? "♪" : "f";
}

export default function MarketingStudioPage() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [posts, setPosts] = useState<StudioPost[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [selectedPost, setSelectedPost] = useState<StudioPost | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("Connecting to your secure workspace…");
  const [error, setError] = useState("");
  const [aiBrief, setAiBrief] = useState("");
  const [aiTone, setAiTone] = useState("Professional");
  const [aiCallToAction, setAiCallToAction] = useState("");
  const [aiConfigured, setAiConfigured] = useState(false);
  const [aiStatusMessage, setAiStatusMessage] = useState("Checking local AI availability…");

  const loadWorkspace = useCallback(async () => {
    const auth = await api<AuthUser>("/auth/me");
    setUser(auth);
    const rows = await api<ApiPost[]>("/posts");
    const aiStatus = await api<{ configured: boolean; message: string }>("/ai/status");
    setAiConfigured(aiStatus.configured);
    setAiStatusMessage(aiStatus.message);
    const mapped = rows.map(fromApi);
    setPosts(mapped);
    setSelectedId((current) => mapped.some((post) => post.id === current) ? current : mapped[0]?.id ?? "");
    setSelectedPost((current) => {
      if (!current) return mapped[0] ?? null;
      return mapped.find((post) => post.id === current.id) ?? mapped[0] ?? null;
    });
    setNotice("Connected. Drafts are stored in the Clarioft Marketing database.");
    setError("");
  }, []);

  useEffect(() => {
    let active = true;
    api<AuthUser>("/auth/me")
      .then(async (auth) => {
        if (!active) return;
        setUser(auth);
        const rows = await api<ApiPost[]>("/posts");
        const aiStatus = await api<{ configured: boolean; message: string }>("/ai/status");
        if (!active) return;
        setAiConfigured(aiStatus.configured);
        setAiStatusMessage(aiStatus.message);
        const mapped = rows.map(fromApi);
        setPosts(mapped);
        setSelectedId(mapped[0]?.id ?? "");
        setSelectedPost(mapped[0] ?? null);
        setNotice("Connected. Drafts are stored in the Clarioft Marketing database.");
      })
      .catch((err: unknown) => {
        if (!active) return;
        setUser({ authenticated: false });
        setNotice("Sign in to access your private Marketing Studio.");
        if (err instanceof Error && !err.message.includes("Authentication required")) setError(err.message);
      })
      .finally(() => { if (active) setHydrated(true); });
    return () => { active = false; };
  }, []);

  const approvedCount = posts.filter((post) => post.status === "approved").length;
  const draftCount = posts.length - approvedCount;

  function selectPost(id: string) {
    setSelectedId(id);
    setSelectedPost(posts.find((post) => post.id === id) ?? null);
  }

  function updateSelected(changes: Partial<StudioPost>) {
    if (!selectedPost) return;
    const updated = { ...selectedPost, ...changes, status: "draft" as Status };
    setSelectedPost(updated);
    setPosts((current) => current.map((post) => post.id === updated.id ? updated : post));
  }

  function createDraft() {
    const post: StudioPost = {
      id: `new-${crypto.randomUUID()}`,
      campaignId: null,
      title: "Untitled social post",
      campaign: "",
      caption: "",
      platforms: ["Facebook"],
      status: "draft",
      revision: 1,
      updatedAt: new Date().toISOString(),
    };
    setSelectedPost(post);
    setSelectedId(post.id);
    setNotice("New unsaved draft. Save it to store it securely in the database.");
    setError("");
  }

  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api<AuthUser>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      setPassword("");
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function saveSelected() {
    if (!selectedPost) return;
    if (!selectedPost.title.trim()) {
      setError("Add a title before saving.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      let campaignId = selectedPost.campaignId;
      if (selectedPost.campaign.trim() && !campaignId) {
        const campaignName = selectedPost.campaign.trim();
        const existingCampaigns = await api<Array<{ id: string; name: string }>>("/campaigns");
        const existingCampaign = existingCampaigns.find(
          (campaign) => campaign.name.toLowerCase() === campaignName.toLowerCase(),
        );
        if (existingCampaign) {
          campaignId = existingCampaign.id;
        } else {
          const campaign = await api<{ id: string }>("/campaigns", {
            method: "POST",
            body: JSON.stringify({ name: campaignName }),
          });
          campaignId = campaign.id;
        }
      }
      const payload = {
        title: selectedPost.title.trim(),
        caption: selectedPost.caption,
        platforms: selectedPost.platforms,
        campaign_id: campaignId,
      };
      const saved = selectedPost.id.startsWith("new-")
        ? await api<ApiPost>("/posts", { method: "POST", body: JSON.stringify(payload) })
        : await api<ApiPost>(`/posts/${selectedPost.id}`, { method: "PATCH", body: JSON.stringify(payload) });
      const mapped = fromApi(saved);
      setPosts((current) => selectedPost.id.startsWith("new-")
        ? [mapped, ...current]
        : current.map((post) => post.id === mapped.id ? mapped : post));
      setSelectedId(mapped.id);
      setSelectedPost(mapped);
      setNotice("Saved to the Clarioft Marketing database.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save this post.");
    } finally {
      setBusy(false);
    }
  }

  async function generateCaption() {
    if (!selectedPost) return;
    if (aiBrief.trim().length < 10) {
      setError("Describe the post idea in at least 10 characters before generating.");
      return;
    }
    if (!selectedPost.platforms.length) {
      setError("Select at least one platform before generating content.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await api<{ caption: string; model: string }>("/ai/generate-caption", {
        method: "POST",
        body: JSON.stringify({ brief: aiBrief.trim(), platforms: selectedPost.platforms, tone: aiTone, call_to_action: aiCallToAction.trim() || null }),
      });
      updateSelected({ caption: result.caption });
      setNotice(`AI draft generated with ${result.model}. Review and save it before approval.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate a caption.");
    } finally {
      setBusy(false);
    }
  }

  async function approveSelected() {
    if (!selectedPost || selectedPost.id.startsWith("new-")) {
      setError("Save this draft before requesting approval.");
      return;
    }
    if (!selectedPost.caption.trim() || !selectedPost.platforms.length) {
      setError("Add a caption and select at least one platform before approval.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const approved = fromApi(await api<ApiPost>(`/posts/${selectedPost.id}/approve`, { method: "POST" }));
      setSelectedPost(approved);
      setPosts((current) => current.map((post) => post.id === approved.id ? approved : post));
      setNotice("Approved revision recorded by the backend. Nothing has been published.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Approval failed.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    setError("");
    try {
      await api("/auth/logout", { method: "POST" });
      setUser({ authenticated: false });
      setPosts([]);
      setSelectedPost(null);
      setSelectedId("");
      setNotice("You have signed out.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign out.");
    } finally {
      setBusy(false);
    }
  }

  function togglePlatform(platform: Platform) {
    if (!selectedPost) return;
    const next = selectedPost.platforms.includes(platform)
      ? selectedPost.platforms.filter((item) => item !== platform)
      : [...selectedPost.platforms, platform];
    updateSelected({ platforms: next });
  }

  const selectedPreview = useMemo(() => selectedPost?.platforms[0] ?? "No channel selected", [selectedPost]);

  if (!hydrated) {
    return <div className="shell"><main className="main"><div className="content"><div className="notice">Connecting to your secure Marketing Studio…</div></div></main></div>;
  }

  if (!user?.authenticated) {
    return (
      <main className="loginShell">
        <section className="loginStory" aria-label="Clarioft Marketing Studio">
          <div className="loginBrand">
            <Image className="loginBrandMark" src="/brand/clarioft-mark.svg" alt="Clarioft Technologies logo" width={43} height={43} priority />
            <span><strong>CLARIOFT</strong><small>TECHNOLOGIES</small></span>
          </div>
          <div className="loginStoryContent">
            <span className="loginKicker"><i /> PRIVATE BRAND WORKSPACE</span>
            <h1>Make every<br /><em>message matter.</em></h1>
            <p>One considered space to plan campaigns, shape content and keep every publication under your control.</p>
            <div className="loginFeatureList">
              <div><span>01</span><p><strong>Plan with purpose</strong><small>Organise campaigns and content in one place.</small></p></div>
              <div><span>02</span><p><strong>Review with confidence</strong><small>Keep approval and publishing decisions in your hands.</small></p></div>
              <div><span>03</span><p><strong>Stay in control</strong><small>Your workspace and connected accounts remain protected.</small></p></div>
            </div>
          </div>
          <div className="loginStoryFooter"><span>SIMPLIFYING BUSINESS THROUGH TECHNOLOGY</span><span>© CLARIOFT TECHNOLOGIES</span></div>
          <div className="loginOrb loginOrbOne" /><div className="loginOrb loginOrbTwo" />
        </section>
        <section className="loginMain">
          <div className="loginTopline"><span>MARKETING STUDIO</span><span><i /> SECURE ACCESS</span></div>
          <form className="loginCard" onSubmit={signIn}>
            <div className="loginCardIcon"><span>↗</span></div>
            <span className="eyebrow">WELCOME BACK</span>
            <h2>Sign in to your workspace</h2>
            <p className="loginIntro">Enter your administrator credentials to continue.</p>
            {error && <div className="loginError" role="alert">{error}</div>}
            <label className="loginField">Email address
              <input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@company.com" />
            </label>
            <label className="loginField">Password
              <input type="password" autoComplete="current-password" required minLength={14} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" />
            </label>
            <button className="loginSubmit" type="submit" disabled={busy}>{busy ? "Signing you in…" : "Continue to workspace"}<span>→</span></button>
            <div className="loginSecurity"><span className="secureDot" /><span>Your session is protected. Never share your sign-in details.</span></div>
            <p className="loginDisabledNote">Social publishing is currently disabled until account connections are configured.</p>
          </form>
          <div className="loginBottomNote">A focused workspace for thoughtful, consistent communication.</div>
        </section>
      </main>
    );
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><Image className="brandMark" src="/brand/clarioft-mark.svg" alt="Clarioft Technologies logo" width={39} height={39} /><span><strong>CLARIOFT</strong><small>MARKETING STUDIO</small></span></div>
        <div className="workspaceLabel">WORKSPACE</div>
        <nav className="sideNav" aria-label="Marketing workspace">
          <a className="activeNav" href="#overview"><span>▦</span> Overview</a>
          <a href="#editor"><span>✎</span> Content studio</a>
          <a href="#library"><span>▤</span> Content library</a>
          <a href="#channels"><span>◎</span> Social channels</a>
          <a href="#workflow"><span>◷</span> Publishing activity</a>
        </nav>
        <div className="sidebarBottom"><span className="secureDot" /><div><strong>Private workspace</strong><small>Signed in as {user.email}</small></div></div>
      </aside>

      <main className="main" id="overview">
        <header className="topbar">
          <div><span className="breadcrumb">Clarioft / Workspace /</span><strong>Marketing Studio</strong></div>
          <div className="topbarRight"><span className="modePill">DATABASE SYNC</span><button className="secondaryButton" onClick={signOut} disabled={busy}>Sign out</button><Image className="avatar" src="/brand/clarioft-mark.svg" alt="Clarioft" width={33} height={33} /></div>
        </header>

        <div className="content">
          <section className="welcome">
            <div><span className="eyebrow">YOUR BRAND, ONE WORKSPACE</span><h1>Marketing, made <em>intentional.</em></h1><p>Plan campaigns, shape platform-ready content and review every post before it goes live.</p></div>
            <button className="primaryButton" onClick={createDraft}>＋ Create a post</button>
          </section>

          <div className="notice"><span>i</span><p>{notice}</p></div>
          {error && <div className="notice" role="alert"><span>!</span><p>{error}</p></div>}

          <section className="stats" aria-label="Content summary">
            <article><span className="statIcon">▤</span><div><small>CONTENT ITEMS</small><strong>{posts.length.toString().padStart(2, "0")}</strong><span>Stored in database</span></div></article>
            <article><span className="statIcon">✎</span><div><small>DRAFTS</small><strong>{draftCount.toString().padStart(2, "0")}</strong><span>Awaiting review</span></div></article>
            <article><span className="statIcon">✓</span><div><small>APPROVED</small><strong>{approvedCount.toString().padStart(2, "0")}</strong><span>Revision approved</span></div></article>
            <article><span className="statIcon">◎</span><div><small>CONNECTED CHANNELS</small><strong>00</strong><span>OAuth not configured</span></div></article>
          </section>

          <section className="workspaceGrid" id="editor">
            <div className="editorPanel">
              <div className="panelHeading"><div><span className="eyebrow">CONTENT WORKBENCH</span><h2>Post editor</h2></div><span className="draftBadge">{selectedPost?.status ?? "No draft"}</span></div>
              {selectedPost ? <>
                <label className="fieldLabel">POST TITLE<input value={selectedPost.title} onChange={(event) => updateSelected({ title: event.target.value })} placeholder="Give this post a working title" /></label>
                <label className="fieldLabel">CAMPAIGN<input value={selectedPost.campaign} onChange={(event) => updateSelected({ campaign: event.target.value, campaignId: null })} placeholder="e.g. Brand awareness" /></label>
                <div className="fieldLabel">PUBLISH TO <span className="fieldHint">Choose the channels this content is intended for.</span></div>
                <div className="platforms" id="channels">
                  {platforms.map((platform) => <button type="button" key={platform} onClick={() => togglePlatform(platform)} className={selectedPost.platforms.includes(platform) ? "platformSelected" : "platformButton"} aria-pressed={selectedPost.platforms.includes(platform)}><span>{platformInitial(platform)}</span>{platform}<small>{selectedPost.platforms.includes(platform) ? "Selected" : "Select"}</small></button>)}
                </div>
                <section className="aiComposer" aria-label="AI content assistant">
                  <div className="aiComposerHeading"><div><span className="eyebrow">CONTENT ASSISTANT</span><strong>Draft with local AI</strong></div><span className={aiConfigured ? "aiLocalBadge aiReady" : "aiLocalBadge aiUnavailable"}>{aiConfigured ? "LOCAL MODEL READY" : "AI NOT CONNECTED"}</span></div>
                  <label className="fieldLabel">WHAT SHOULD THIS POST COMMUNICATE?<textarea value={aiBrief} onChange={(event) => setAiBrief(event.target.value)} rows={3} placeholder="Example: Explain how a simple POS system helps a small shop track stock and daily sales." /></label>
                  <div className="aiOptions"><label className="fieldLabel">TONE<select value={aiTone} onChange={(event) => setAiTone(event.target.value)}><option>Professional</option><option>Friendly</option><option>Educational</option><option>Persuasive</option></select></label><label className="fieldLabel">CALL TO ACTION<input value={aiCallToAction} onChange={(event) => setAiCallToAction(event.target.value)} placeholder="e.g. Message us to discuss your needs" /></label></div>
                  <button type="button" className="aiGenerateButton" onClick={generateCaption} disabled={busy || !aiConfigured || !aiBrief.trim() || !selectedPost.platforms.length}>{busy ? "Working…" : "✦ Generate caption"}</button>
                  <p className="aiComposerHint">{aiStatusMessage} Generated copy is only a draft. Check every claim, edit it and save it yourself. No content is published automatically.</p>
                </section>
                <label className="fieldLabel">CAPTION<textarea value={selectedPost.caption} onChange={(event) => updateSelected({ caption: event.target.value })} rows={9} placeholder="Your reviewed caption will appear here..." /></label>
                <div className="editorFooter"><span>Revision {selectedPost.revision} · changes must be saved before approval</span><button className="secondaryButton" onClick={saveSelected} disabled={busy}>{busy ? "Saving…" : "Save draft"}</button></div>
                <div className="approvalRow"><div><strong>Review before publishing</strong><small>Approval records your review only. It does not publish the post.</small></div><button className="approveButton" onClick={approveSelected} disabled={busy || selectedPost.id.startsWith("new-")}>✓ Approve content</button></div>
              </> : <div className="emptyState"><h3>Your content library is ready.</h3><p>Create your first draft to start planning a campaign.</p><button className="primaryButton" onClick={createDraft}>＋ Create your first post</button></div>}
            </div>

            <aside className="previewColumn">
              <div className="previewPanel">
                <div className="panelHeading"><div><span className="eyebrow">LIVE PREVIEW</span><h2>Social post</h2></div><span className="previewDots">•••</span></div>
                <div className="socialCard">
                  <div className="socialHeader"><Image className="socialAvatar" src="/brand/clarioft-mark.svg" alt="Clarioft" width={31} height={31} /><div><strong>Clarioft Technologies</strong><small>Preview · {selectedPreview}</small></div><span className="previewDots">•••</span></div>
                  <p className="previewCaption">{selectedPost?.caption || "Your post caption will appear here as you write it."}</p>
                  <div className="previewVisual"><Image className="visualMark" src="/brand/clarioft-mark.svg" alt="Clarioft Technologies" width={38} height={38} /><strong>SIMPLIFYING BUSINESS<br />THROUGH TECHNOLOGY</strong><small>Practical systems. Clearer workflows.</small></div>
                  <div className="socialActions"><span>♡ Like</span><span>◯ Comment</span><span>↗ Share</span></div>
                </div>
                <p className="previewFootnote">Illustrative preview only. Final appearance varies by platform.</p>
              </div>
              <div className="workflowPanel" id="workflow"><span className="eyebrow">PUBLISHING SAFEGUARD</span><h3>Nothing goes live without you.</h3><p>Social publishing remains switched off until official account authorization, backend token protection and server-side approval checks are in place.</p><div className="disabledPublish"><span>↗</span> Publishing not connected</div></div>
            </aside>
          </section>

          <section className="libraryPanel" id="library">
            <div className="panelHeading"><div><span className="eyebrow">YOUR CONTENT</span><h2>Draft library</h2></div><span className="libraryCount">{posts.length} items</span></div>
            <div className="postList">
              {posts.map((post) => <button type="button" key={post.id} className={post.id === selectedId ? "postRowActive" : "postRow"} onClick={() => selectPost(post.id)}><span className="postType">Aa</span><span className="postInfo"><strong>{post.title || "Untitled post"}</strong><small>{post.campaign || "Unassigned campaign"} · {post.platforms.join(", ") || "No channels"}</small></span><span className={post.status === "approved" ? "approvedStatus" : "draftStatus"}>{post.status}</span><span className="rowArrow">↗</span></button>)}
              {!posts.length && <p className="previewFootnote">No saved posts yet. Create a draft to begin.</p>}
            </div>
          </section>
          <footer className="footer"><span>CLARIOFT TECHNOLOGIES</span><span>MARKETING STUDIO · CONNECTED WORKSPACE</span></footer>
        </div>
      </main>
    </div>
  );
}
