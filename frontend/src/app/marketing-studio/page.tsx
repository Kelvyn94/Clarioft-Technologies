'use client';

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";

type Platform = "Facebook" | "Instagram" | "LinkedIn" | "TikTok";
type Status = "draft" | "approved" | "rejected";
type MediaAsset = { id: string; post_id: string; provider: "canva"; asset_type: "image" | "canva_design" | "carousel" | "video"; title: string; external_asset_id: string | null; share_url: string | null; preview_url: string | null; width?: number | null; height?: number | null; page_count: number | null; duration_seconds: number | null; metadata: Record<string, unknown>; created_at: string };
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
  media_assets: MediaAsset[];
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
  mediaAssets: MediaAsset[];
};
type AuthUser = { authenticated: boolean; email?: string | null };
type CampaignTemplate = { id: string; name: string; sector: string; target_audience: string; objective: string; problem_angles: string[]; formats: string[]; platforms: Platform[] };
type CampaignSummary = { id: string; name: string; sector: string | null; target_audience: string | null; description: string | null; status: string };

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
    mediaAssets: post.media_assets ?? [],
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
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [campaignTemplates, setCampaignTemplates] = useState<CampaignTemplate[]>([]);
  const [sectorFilter, setSectorFilter] = useState("all");
  const [selectedId, setSelectedId] = useState("");
  const [selectedPost, setSelectedPost] = useState<StudioPost | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("Connecting to your secure workspace…");
  const [error, setError] = useState("");
  const [importJson, setImportJson] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [mediaTitle, setMediaTitle] = useState("");
  const [mediaType, setMediaType] = useState<MediaAsset["asset_type"]>("image");
  const [mediaShareUrl, setMediaShareUrl] = useState("");
  const [mediaExternalAssetId, setMediaExternalAssetId] = useState("");
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState("");
  const [mediaPageCount, setMediaPageCount] = useState("3");
  const [mediaDuration, setMediaDuration] = useState("");
  const [mediaWidth, setMediaWidth] = useState("");
  const [mediaHeight, setMediaHeight] = useState("");

  const loadWorkspace = useCallback(async () => {
    const auth = await api<AuthUser>("/auth/me");
    setUser(auth);
    const [rows, campaignRows, templateRows] = await Promise.all([
      api<ApiPost[]>("/posts"),
      api<CampaignSummary[]>("/campaigns"),
      api<CampaignTemplate[]>("/campaign-templates"),
    ]);
    setCampaigns(campaignRows);
    setCampaignTemplates(templateRows);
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
        const [rows, campaignRows, templateRows] = await Promise.all([
          api<ApiPost[]>("/posts"),
          api<CampaignSummary[]>("/campaigns"),
          api<CampaignTemplate[]>("/campaign-templates"),
        ]);
        if (!active) return;
        setCampaigns(campaignRows);
        setCampaignTemplates(templateRows);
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
  const draftCount = posts.filter((post) => post.status === "draft").length;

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
      mediaAssets: [],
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

  function applyCampaignTemplate(template: CampaignTemplate) {
    setImportJson(JSON.stringify({
      name: template.name,
      description: `Objective: ${template.objective}. Problem angles: ${template.problem_angles.join("; ")}.`,
      sector: template.sector,
      target_audience: template.target_audience,
      posts: [{
        title: `[Draft title] ${template.name}`,
        caption: `[Replace with researched, verified copy for: ${template.problem_angles[0]}]`,
        platforms: template.platforms,
      }],
    }, null, 2));
    setImportOpen(true);
    setNotice(`Loaded the ${template.name} starter. Refine the post content before importing.`);
  }

  async function importCampaign() {
    setBusy(true);
    setError("");
    try {
      const parsed = JSON.parse(importJson) as { name?: string; description?: string; sector?: string; target_audience?: string; posts?: Array<{ title?: string; caption?: string; platforms?: Platform[] }> };
      if (!parsed.name || !Array.isArray(parsed.posts) || parsed.posts.length < 1 || parsed.posts.length > 20) {
        throw new Error("The package needs a campaign name and between 1 and 20 posts.");
      }
      const allowed: Platform[] = ["Facebook", "Instagram", "LinkedIn", "TikTok"];
      for (const post of parsed.posts) {
        if (!post.title?.trim() || !post.caption?.trim() || !Array.isArray(post.platforms) || !post.platforms.length || post.platforms.some((item) => !allowed.includes(item))) {
          throw new Error("Every post needs a title, caption and valid platform selection.");
        }
      }
      const imported = await api<{ campaign_name: string; posts: ApiPost[] }>("/campaigns/import", { method: "POST", body: JSON.stringify(parsed) });
      const [createdCampaigns, createdTemplates] = await Promise.all([api<CampaignSummary[]>("/campaigns"), api<CampaignTemplate[]>("/campaign-templates")]);
      setCampaigns(createdCampaigns); setCampaignTemplates(createdTemplates);
      const created = imported.posts.map(fromApi);
      setPosts((current) => [...created, ...current]);
      setSelectedPost(created[0]);
      setSelectedId(created[0].id);
      setImportJson("");
      setImportOpen(false);
      setNotice(`Imported ${created.length} campaign posts into Marketing Studio as drafts.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not import this campaign package.");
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

  async function rejectSelected() {
    if (!selectedPost || selectedPost.id.startsWith("new-")) return;
    setBusy(true);
    setError("");
    try {
      const rejected = fromApi(await api<ApiPost>(`/posts/${selectedPost.id}/reject`, { method: "POST" }));
      setSelectedPost(rejected);
      setPosts((current) => current.map((post) => post.id === rejected.id ? rejected : post));
      setNotice("Rejected. This revision remains saved and is not publishable.");
    } catch (err) { setError(err instanceof Error ? err.message : "Rejection failed."); }
    finally { setBusy(false); }
  }

  async function attachMedia() {
    if (!selectedPost || selectedPost.id.startsWith("new-")) {
      setError("Save the post before attaching its Canva design.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api<MediaAsset>(`/posts/${selectedPost.id}/media`, { method: "POST", body: JSON.stringify({ provider: "canva", asset_type: mediaType, title: mediaTitle, share_url: mediaShareUrl.trim() || null, external_asset_id: mediaExternalAssetId.trim() || null, preview_url: mediaPreviewUrl || null, page_count: mediaType === "carousel" ? Number(mediaPageCount) : null, duration_seconds: mediaDuration ? Number(mediaDuration) : null, metadata: mediaType === "video" ? { width: Number(mediaWidth), height: Number(mediaHeight) } : {} }) });
      const refreshed = fromApi(await api<ApiPost>(`/posts/${selectedPost.id}`));
      setSelectedPost(refreshed);
      setPosts((current) => current.map((post) => post.id === refreshed.id ? refreshed : post));
      setMediaTitle(""); setMediaShareUrl(""); setMediaExternalAssetId(""); setMediaPreviewUrl(""); setMediaDuration(""); setMediaWidth(""); setMediaHeight("");
      setNotice("Canva media linked to this post and saved in the Marketing database.");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not attach Canva media."); }
    finally { setBusy(false); }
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
    return (
      <main className="studioLoading" role="status" aria-live="polite" aria-label="Connecting to Clarioft Marketing Studio">
        <div className="studioLoadingGlow studioLoadingGlowOne" />
        <div className="studioLoadingGlow studioLoadingGlowTwo" />
        <div className="studioLoadingTop">
          <div className="studioLoadingBrand">
            <Image src="/brand/clarioft-mark.svg" alt="" width={34} height={42} priority />
            <span><strong>CLARIOFT</strong><small>TECHNOLOGIES</small></span>
          </div>
          <span className="studioLoadingSecure"><i /> SECURE WORKSPACE</span>
        </div>
        <section className="studioLoadingBody">
          <div className="studioLoadingIntro">
            <span className="studioLoadingKicker"><i /> MARKETING STUDIO</span>
            <h1>Preparing your <em>workspace.</em></h1>
            <p>Securing your session and bringing your campaigns, drafts and creative assets together.</p>
            <div className="studioLoadingProgress"><span /><span /><span /></div>
            <div className="studioLoadingStatus"><i /><span>Connecting to your secure Marketing Studio…</span></div>
          </div>
          <div className="studioSkeleton" aria-hidden="true">
            <div className="studioSkeletonHeader"><span /><span /></div>
            <div className="studioSkeletonStats"><i /><i /><i /></div>
            <div className="studioSkeletonGrid"><div className="studioSkeletonEditor"><i /><i /><i /><i /><i /></div><div className="studioSkeletonPreview"><i /><i /><i /></div></div>
          </div>
        </section>
        <footer className="studioLoadingFooter"><span>SIMPLIFYING BUSINESS THROUGH TECHNOLOGY</span><span>YOUR WORKSPACE · YOUR CONTROL</span></footer>
      </main>
    );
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

          <section className="importPanel">
            <div className="importPanelHeader"><div><span className="eyebrow">SECTOR-AWARE CAMPAIGNS</span><h2>Campaign templates</h2><p>Start with a sector-specific audience and problem framework. Review and replace the starter copy before importing.</p></div></div>
            <div className="platforms" aria-label="Sector campaign templates">
              {campaignTemplates.map((template) => <button className="platformButton" type="button" key={template.id} onClick={() => applyCampaignTemplate(template)}><span>✦</span>{template.name}<small>Use template</small></button>)}
            </div>
            <div className="fieldLabel" style={{ marginTop: 18 }}>CAMPAIGN LIBRARY · FILTER BY SECTOR
              <select value={sectorFilter} onChange={(event) => setSectorFilter(event.target.value)}>
                <option value="all">All sectors</option>
                <option value="retail_wholesale">Retail & wholesale</option>
                <option value="healthcare">Healthcare / clinics</option>
                <option value="education">Schools & education</option>
                <option value="hardware">Hardware</option>
                <option value="agriculture">Agriculture / agrovets</option>
                <option value="professional_services">Professional services</option>
                <option value="general_sme">General SMEs</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div className="postList">
              {campaigns.filter((campaign) => sectorFilter === "all" || campaign.sector === sectorFilter).map((campaign) => <article className="postRow" key={campaign.id}><span className="postType">▤</span><span className="postInfo"><strong>{campaign.name}</strong><small>{campaign.sector ?? "Legacy / unclassified"} · {campaign.target_audience ?? "Audience not specified"}</small></span><span className="draftStatus">{campaign.status}</span></article>)}
              {!campaigns.some((campaign) => sectorFilter === "all" || campaign.sector === sectorFilter) && <p className="previewFootnote">No campaigns in this sector yet.</p>}
            </div>
          </section>

          <section className="importPanel">
            <div className="importPanelHeader"><div><span className="eyebrow">CHATGPT CAMPAIGN HANDOFF</span><h2>Bring your AI-created content into Clarioft</h2><p>Create your campaign with ChatGPT, then import the structured package here. No API subscription or local AI model is needed.</p></div><button className="secondaryButton" type="button" onClick={() => setImportOpen((value) => !value)}>{importOpen ? "Close importer" : "Import campaign"}</button></div>
            {importOpen && <div className="importPanelBody"><label className="fieldLabel">CAMPAIGN JSON PACKAGE<textarea rows={10} value={importJson} onChange={(event) => setImportJson(event.target.value)} placeholder={'Paste the campaign JSON supplied by ChatGPT…'} /></label><div className="importActions"><span>Up to 20 posts per campaign. Imported posts remain drafts.</span><button className="primaryButton" type="button" onClick={importCampaign} disabled={busy || !importJson.trim()}>{busy ? "Importing…" : "Import drafts"}</button></div><button className="textButton" type="button" onClick={() => setImportJson(JSON.stringify({ name: "Clarioft weekly campaign", description: "A sample campaign created with ChatGPT.", posts: [{ title: "Business technology that works for you", caption: "Practical technology can make everyday business operations clearer and easier to manage. Talk to Clarioft Technologies about systems designed around your workflows.", platforms: ["Facebook", "LinkedIn"] }] }, null, 2))}>Load example package</button></div>}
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
                <label className="fieldLabel">CAPTION<textarea value={selectedPost.caption} onChange={(event) => updateSelected({ caption: event.target.value })} rows={9} placeholder="Your reviewed caption will appear here..." /></label>
                <div className="editorFooter"><span>Revision {selectedPost.revision} · changes must be saved before approval</span><button className="secondaryButton" onClick={saveSelected} disabled={busy}>{busy ? "Saving…" : "Save draft"}</button></div>
                <section className="mediaWorkbench" aria-label="Attached media"><div className="mediaHeading"><div><span className="eyebrow">CREATIVE ASSETS</span><h3>Media linked to this post</h3></div><span>{selectedPost.mediaAssets.length} assets</span></div>
                  {selectedPost.mediaAssets.map((asset) => <article className="mediaAssetCard" key={asset.id}>{asset.preview_url ? (asset.share_url ? <a href={asset.share_url} target="_blank" rel="noreferrer"><img src={asset.preview_url} alt={asset.title} /></a> : <img src={asset.preview_url} alt={asset.title} />) : <div className="mediaAssetIcon">{asset.asset_type === "video" ? "▶" : asset.asset_type === "carousel" ? "▤" : "▧"}</div>}<div className="mediaAssetInfo"><strong>{asset.title}</strong><small>{asset.asset_type.replace("_", " ").toUpperCase()}{asset.page_count ? ` · ${asset.page_count} pages` : ""}{asset.duration_seconds ? ` · ${asset.duration_seconds}s` : ""}{asset.width && asset.height ? ` · ${asset.width}×${asset.height}` : ""}</small>{asset.share_url ? <a href={asset.share_url} target="_blank" rel="noreferrer">Open editable Canva design ↗</a> : <small>Standalone Canva asset · {asset.external_asset_id}</small>}</div></article>)}
                  {!selectedPost.mediaAssets.length && <p className="mediaEmpty">No creative assets attached yet. Add a Canva design link or a standalone Canva asset ID with its preview URL.</p>}
                  <div className="mediaAttachForm"><strong>Attach a Canva asset</strong><label>Asset type<select value={mediaType} onChange={(event) => setMediaType(event.target.value as MediaAsset["asset_type"])}><option value="image">Single image</option><option value="canva_design">Editable design</option><option value="carousel">3-slide carousel</option><option value="video">Short vertical video</option></select></label><label>Asset title<input value={mediaTitle} onChange={(event) => setMediaTitle(event.target.value)} placeholder="e.g. Retail stock control visual" /></label><label>Canva share URL (optional for standalone assets)<input type="url" value={mediaShareUrl} onChange={(event) => setMediaShareUrl(event.target.value)} placeholder="https://www.canva.com/design/..." /></label><label>Canva asset ID (for standalone media)<input value={mediaExternalAssetId} onChange={(event) => setMediaExternalAssetId(event.target.value)} placeholder="e.g. VAHeElI1KmE" /></label><label>Preview image URL (optional)<input type="url" value={mediaPreviewUrl} onChange={(event) => setMediaPreviewUrl(event.target.value)} placeholder="Canva-hosted preview URL" /></label>{mediaType === "carousel" && <label>Slide count<input type="number" min="3" max="3" value={mediaPageCount} onChange={(event) => setMediaPageCount(event.target.value)} /></label>}{mediaType === "video" && <><label>Duration in seconds<input type="number" min="1" max="3600" value={mediaDuration} onChange={(event) => setMediaDuration(event.target.value)} /></label><label>Actual video width<input type="number" min="1" value={mediaWidth} onChange={(event) => setMediaWidth(event.target.value)} placeholder="e.g. 768" /></label><label>Actual video height<input type="number" min="1" value={mediaHeight} onChange={(event) => setMediaHeight(event.target.value)} placeholder="e.g. 1344" /></label></>}<button className="secondaryButton" type="button" onClick={attachMedia} disabled={busy || !mediaTitle.trim() || (!mediaShareUrl.trim() && !mediaExternalAssetId.trim()) || (mediaType === "video" && (!mediaWidth || !mediaHeight || !mediaDuration)) || selectedPost.id.startsWith("new-")}>＋ Attach media</button></div>
                </section>
                <div className="approvalRow"><div><strong>Review before publishing</strong><small>Approval records your review only. It does not publish the post.</small></div><div className="approvalActions"><button className="rejectButton" onClick={rejectSelected} disabled={busy || selectedPost.id.startsWith("new-")}>Reject</button><button className="approveButton" onClick={approveSelected} disabled={busy || selectedPost.id.startsWith("new-")}>✓ Approve content</button></div></div>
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
              {posts.map((post) => <button type="button" key={post.id} className={post.id === selectedId ? "postRowActive" : "postRow"} onClick={() => selectPost(post.id)}><span className="postType">{post.mediaAssets.length ? "▧" : "Aa"}</span><span className="postInfo"><strong>{post.title || "Untitled post"}</strong><small>{post.campaign || "Unassigned campaign"} · {post.platforms.join(", ")} · {post.mediaAssets.length} media</small></span><span className={post.status === "approved" ? "approvedStatus" : post.status === "rejected" ? "rejectedStatus" : "draftStatus"}>{post.status}</span><span className="rowArrow">↗</span></button>)}
              {!posts.length && <p className="previewFootnote">No saved posts yet. Create a draft to begin.</p>}
            </div>
          </section>
          <footer className="footer"><span>CLARIOFT TECHNOLOGIES</span><span>MARKETING STUDIO · CONNECTED WORKSPACE</span></footer>
        </div>
      </main>
    </div>
  );
}
