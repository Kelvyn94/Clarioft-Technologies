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
type AnalyticsReadiness = { enabled: boolean; storage_ready: boolean; missing_storage_objects?: string[]; source_connections: string[]; message: string; supported_metrics: string[]; required_dimensions: string[] };
type AnalyticsSummaryRow = { platform: Platform; metric: string; reporting_date: string; total: number };
type SocialProvider = { platform: Platform; oauth_configured: boolean; connection_count: number; connect_enabled: boolean; status: string; required_environment: string[] };
type SocialConnections = { enabled: boolean; providers: SocialProvider[]; connections: Array<{ id: string; platform: Platform; account_name: string | null; status: string; scopes: string[] }>; publishing_enabled: boolean; message: string };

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
  const [previewPlatform, setPreviewPlatform] = useState<Platform>("Facebook");
  const [analyticsReadiness, setAnalyticsReadiness] = useState<AnalyticsReadiness | null>(null);
  const [analyticsSummary, setAnalyticsSummary] = useState<AnalyticsSummaryRow[]>([]);
  const [analyticsFile, setAnalyticsFile] = useState<File | null>(null);
  const [analyticsImportBusy, setAnalyticsImportBusy] = useState(false);
  const [analyticsImportMessage, setAnalyticsImportMessage] = useState("");
  const [claudeBriefCopied, setClaudeBriefCopied] = useState(false);
  const [sharingPlatform, setSharingPlatform] = useState<Platform | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [socialConnections, setSocialConnections] = useState<SocialConnections | null>(null);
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
    const [rows, campaignRows, templateRows, analytics, connections] = await Promise.all([
      api<ApiPost[]>("/posts"),
      api<CampaignSummary[]>("/campaigns"),
      api<CampaignTemplate[]>("/campaign-templates"),
      api<AnalyticsReadiness>("/analytics/status"),
      api<SocialConnections>("/connections"),
    ]);
    setAnalyticsReadiness(analytics);
    setSocialConnections(connections);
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
        const [rows, campaignRows, templateRows, analytics, connections] = await Promise.all([
          api<ApiPost[]>("/posts"),
          api<CampaignSummary[]>("/campaigns"),
          api<CampaignTemplate[]>("/campaign-templates"),
          api<AnalyticsReadiness>("/analytics/status"),
          api<SocialConnections>("/connections"),
            ]);
        if (!active) return;
        setCampaigns(campaignRows);
        setCampaignTemplates(templateRows);
        setAnalyticsReadiness(analytics);
        setSocialConnections(connections);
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

  async function splitIntoPlatformVariations() {
    if (!selectedPost || selectedPost.id.startsWith("new-") || !selectedPost.campaignId || selectedPost.platforms.length < 2) {
      setError("Save this post under a campaign and select at least two platforms before creating variations.");
      return;
    }
    const existingVariations = posts.filter((post) => post.campaignId === selectedPost.campaignId && post.id !== selectedPost.id);
    const missing = selectedPost.platforms.filter((platform) => !existingVariations.some((post) => post.platforms.includes(platform)));
    if (!missing.length) {
      setNotice("This campaign already has a draft variation for each selected platform.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const created = await Promise.all(missing.map((platform) => api<ApiPost>("/posts", {
        method: "POST",
        body: JSON.stringify({
          title: `${selectedPost.title} — ${platform}`,
          caption: selectedPost.caption,
          platforms: [platform],
          campaign_id: selectedPost.campaignId,
        }),
      })));
      const mapped = created.map(fromApi);
      setPosts((current) => [...mapped, ...current]);
      setSelectedPost(mapped[0]);
      setSelectedId(mapped[0].id);
      setNotice(`Created ${mapped.length} separate platform variation draft(s). Edit each caption and creative independently.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create platform variations.");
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

  async function copyCaptionAndOpen(platform: Platform) {
    if (!selectedPost || selectedPost.status !== "approved") {
      setError("Approve and save this post before sharing it to a social platform.");
      return;
    }
    const destinations: Record<Platform, string> = {
      Facebook: "https://www.facebook.com/",
      Instagram: "https://www.instagram.com/",
      LinkedIn: "https://www.linkedin.com/feed/",
      TikTok: "https://www.tiktok.com/upload",
    };
    setSharingPlatform(platform);
    setError("");
    const shareWindow = window.open(destinations[platform], "_blank", "noopener,noreferrer");
    try {
      await navigator.clipboard.writeText(selectedPost.caption);
      setNotice(
        platform + " opened in a new tab. Your approved caption is copied—paste it into the post composer, attach the creative from Canva, review it, and publish inside " + platform + "."
      );
    } catch {
      setError("Could not copy the caption automatically. Copy it from the editor, then paste it into " + platform + ".");
      if (!shareWindow) setNotice(platform + " opened. Copy the caption from the editor before posting.");
    } finally {
      setSharingPlatform(null);
    }
  }

  async function copyClaudeBrief() {
    const campaign = selectedPost?.campaign || selectedPost?.title || "New Clarioft campaign";
    const relatedPosts = selectedPost?.campaignId ? posts.filter((post) => post.campaignId === selectedPost.campaignId) : selectedPost ? [selectedPost] : [];
    const context = [
      "You are helping Clarioft Technologies, a Kenyan SME technology provider.",
      "Brand: Clarioft Technologies. Tagline: Simplifying Business Through Technology.",
      "Brand colours: teal #19C6B1 and deep navy #0B1725. Keep claims factual; do not invent customers, results, prices or capabilities.",
      "Target market: Kenyan SMEs, initially Kiambu County and wholesale/retail businesses.",
      "Develop practical, audience-specific social content. Return separate Facebook, Instagram, LinkedIn and TikTok adaptations where relevant. Include visual and short-video concepts only when useful.",
      "Focus on qualified enquiries, not vanity metrics. Label assumptions and request missing product facts instead of inventing them.",
      "",
      "CAMPAIGN: " + campaign,
      "SELECTED POST: " + (selectedPost?.title ?? "Not selected"),
      "PLATFORMS: " + (selectedPost?.platforms.join(", ") || "Facebook, Instagram, LinkedIn, TikTok"),
      "CURRENT CAPTION: " + (selectedPost?.caption || "No caption drafted yet."),
      "RELATED POSTS: " + relatedPosts.map((post) => post.title + " [" + post.platforms.join(", ") + "]").join("; "),
      "VERIFIED ANALYTICS: " + (analyticsSummary.length ? analyticsSummary.slice(0, 12).map((row) => row.reporting_date + " " + row.platform + " " + row.metric + "=" + row.total).join("; ") : "No verified metrics imported. Do not assume performance figures."),
      "",
      "Return: objective and audience; platform-specific copy; CTA; visual/image prompt; optional 20-30 second video script; simple measurement plan."
    ].join("\n");
    try {
      await navigator.clipboard.writeText(context);
      setClaudeBriefCopied(true);
      setNotice("Claude-ready campaign brief copied. Paste it into Claude, review the result, then bring approved copy back into the editor.");
      window.setTimeout(() => setClaudeBriefCopied(false), 3500);
    } catch {
      setError("Clipboard access was blocked. Copy the campaign details manually.");
    }
  }

  async function importAnalyticsCsv() {
    if (!analyticsFile || !analyticsReadiness?.storage_ready) return;
    setAnalyticsImportBusy(true);
    setAnalyticsImportMessage("");
    setError("");
    try {
      const response = await fetch("/api/marketing/analytics/import", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "text/csv", "X-CSRF-Token": csrfToken() },
        body: analyticsFile,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        const detail = result.detail;
        throw new Error(typeof detail === "string" ? detail : (detail?.message || ("CSV import failed (" + response.status + ").")));
      }
      setAnalyticsImportMessage("Import complete: " + result.accepted_rows + " accepted, " + result.rejected_rows + " rejected. Duplicate files are blocked.");
      setAnalyticsSummary(await api<AnalyticsSummaryRow[]>("/analytics/summary"));
      setAnalyticsFile(null);
    } catch (err) {
      setAnalyticsImportMessage(err instanceof Error ? err.message : "Could not import this CSV.");
    } finally {
      setAnalyticsImportBusy(false);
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

  const selectedPreview = useMemo(() => selectedPost?.platforms.includes(previewPlatform) ? previewPlatform : selectedPost?.platforms[0] ?? "No channel selected", [selectedPost, previewPlatform]);
  const campaignVariations = useMemo(() => selectedPost?.campaignId ? posts.filter((post) => post.campaignId === selectedPost.campaignId) : [], [posts, selectedPost]);
  const selectedCreative = selectedPost?.mediaAssets.find((asset) => asset.preview_url && (asset.asset_type === "image" || asset.asset_type === "carousel"));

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
      {sidebarOpen && <button className="sidebarScrim" type="button" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
      <aside className={"sidebar" + (sidebarOpen ? " sidebarOpen" : "")}>
        <div className="brand"><Image className="brandMark" src="/brand/clarioft-mark.svg" alt="Clarioft Technologies logo" width={39} height={39} /><span><strong>CLARIOFT</strong><small>MARKETING STUDIO</small></span></div>
        <div className="workspaceLabel">WORKSPACE</div>
        <nav className="sideNav" aria-label="Marketing workspace">
          <a className="activeNav" href="#overview" onClick={() => setSidebarOpen(false)}><span>▦</span> Overview</a>
          <a href="#editor" onClick={() => setSidebarOpen(false)}><span>✎</span> Create & review</a>
          <a href="#ai-assistant" onClick={() => setSidebarOpen(false)}><span>✦</span> Claude handoff</a>
          <a href="#library" onClick={() => setSidebarOpen(false)}><span>▤</span> Saved content</a>
          <a href="#analytics" onClick={() => setSidebarOpen(false)}><span>⌁</span> Performance</a>
          <a href="#social-connections" onClick={() => setSidebarOpen(false)}><span>◎</span> Social channels</a>
          <a href="#workflow" onClick={() => setSidebarOpen(false)}><span>◷</span> Publishing status</a>
        </nav>
        <div className="sidebarBottom"><span className="secureDot" /><div><strong>Private workspace</strong><small>Signed in as {user.email}</small></div></div>
      </aside>

      <main className="main" id="overview">
        <header className="topbar">
          <div className="topbarLeft"><button className="menuToggle" type="button" aria-label="Open navigation" aria-expanded={sidebarOpen} onClick={() => setSidebarOpen(true)}>☰</button><span className="breadcrumb">Clarioft / Workspace /</span><strong>Marketing Studio</strong></div>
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
            <article><span className="statIcon">◎</span><div><small>CONNECTED CHANNELS</small><strong>{socialConnections?.providers.filter((provider) => provider.connection_count > 0).length ?? 0}</strong><span>Linked business channels</span></div></article>
          </section>

          <section className="assistantPanel" id="ai-assistant">
            <div className="assistantHeader">
              <div><span className="eyebrow">FREE MANUAL AI WORKFLOW</span><h2>Prepare a brief for Claude</h2><p>Copy your brand rules, selected post, campaign context and verified metrics. Paste the brief into Claude; no paid API key or MCP change is needed.</p></div>
              <span className="assistantStatus">COPY → PASTE → REVIEW</span>
            </div>
            <div className="assistantActions">
              <span>Claude creates strategy, platform variations and creative prompts. You decide what returns to the editor; nothing is published automatically.</span>
              <button className="primaryButton" type="button" onClick={copyClaudeBrief}>{claudeBriefCopied ? "Brief copied ✓" : "Copy brief for Claude →"}</button>
            </div>
          </section>

          <details className="importPanel optionalPanel">
            <summary className="optionalSummary"><span><small>OPTIONAL WORKFLOW</small><strong>Campaign templates & sector library</strong></span><span className="summaryHint">Open when planning a new campaign</span></summary>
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
          </details>

          <details className="importPanel optionalPanel">
            <summary className="optionalSummary"><span><small>OPTIONAL WORKFLOW</small><strong>Import a campaign from ChatGPT</strong></span><span className="summaryHint">Open only when importing structured drafts</span></summary>
            <div className="importPanelHeader"><div><span className="eyebrow">CHATGPT CAMPAIGN HANDOFF</span><h2>Bring your AI-created content into Clarioft</h2><p>Create your campaign with ChatGPT, then import the structured package here. No API subscription or local AI model is needed.</p></div><button className="secondaryButton" type="button" onClick={() => setImportOpen((value) => !value)}>{importOpen ? "Close importer" : "Import campaign"}</button></div>
            {importOpen && <div className="importPanelBody"><label className="fieldLabel">CAMPAIGN JSON PACKAGE<textarea rows={10} value={importJson} onChange={(event) => setImportJson(event.target.value)} placeholder={'Paste the campaign JSON supplied by ChatGPT…'} /></label><div className="importActions"><span>Up to 20 posts per campaign. Imported posts remain drafts.</span><button className="primaryButton" type="button" onClick={importCampaign} disabled={busy || !importJson.trim()}>{busy ? "Importing…" : "Import drafts"}</button></div><button className="textButton" type="button" onClick={() => setImportJson(JSON.stringify({ name: "Clarioft weekly campaign", description: "A sample campaign created with ChatGPT.", posts: [{ title: "Business technology that works for you", caption: "Practical technology can make everyday business operations clearer and easier to manage. Talk to Clarioft Technologies about systems designed around your workflows.", platforms: ["Facebook", "LinkedIn"] }] }, null, 2))}>Load example package</button></div>}
          </details>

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
                <div className="editorFooter"><span>One campaign can contain separately edited drafts for each channel.</span><button className="secondaryButton" type="button" onClick={splitIntoPlatformVariations} disabled={busy || selectedPost.id.startsWith("new-") || !selectedPost.campaignId || selectedPost.platforms.length < 2}>Create platform variations</button></div>
                {campaignVariations.length > 0 && <section className="mediaWorkbench" aria-label="Campaign platform variations"><div className="mediaHeading"><div><span className="eyebrow">PARENT CAMPAIGN</span><h3>Platform variations</h3></div><span>{campaignVariations.length} drafts</span></div><div className="postList">{campaignVariations.map((variation) => <button type="button" className={variation.id === selectedPost.id ? "postRowActive" : "postRow"} key={variation.id} onClick={() => selectPost(variation.id)}><span className="postType">{variation.platforms.map(platformInitial).join("")}</span><span className="postInfo"><strong>{variation.title}</strong><small>{variation.platforms.join(", ")} · revision {variation.revision}</small></span><span className="draftStatus">{variation.status}</span></button>)}</div></section>}
                <label className="fieldLabel">CAPTION<textarea value={selectedPost.caption} onChange={(event) => updateSelected({ caption: event.target.value })} rows={9} placeholder="Your reviewed caption will appear here..." /></label>
                <div className="editorFooter"><span>Revision {selectedPost.revision} · changes must be saved before approval</span><button className="secondaryButton" onClick={saveSelected} disabled={busy}>{busy ? "Saving…" : "Save draft"}</button></div>
                <section className="mediaWorkbench" aria-label="Attached media"><div className="mediaHeading"><div><span className="eyebrow">CREATIVE ASSETS</span><h3>Media linked to this post</h3></div><span>{selectedPost.mediaAssets.length} assets</span></div>
                  {selectedPost.mediaAssets.map((asset) => <article className="mediaAssetCard" key={asset.id}>{asset.preview_url ? (asset.share_url ? <a href={asset.share_url} target="_blank" rel="noreferrer"><Image src={asset.preview_url} alt={asset.title} width={160} height={120} unoptimized /></a> : <Image src={asset.preview_url} alt={asset.title} width={160} height={120} unoptimized />) : <div className="mediaAssetIcon">{asset.asset_type === "video" ? "▶" : asset.asset_type === "carousel" ? "▤" : "▧"}</div>}<div className="mediaAssetInfo"><strong>{asset.title}</strong><small>{asset.asset_type.replace("_", " ").toUpperCase()}{asset.page_count ? ` · ${asset.page_count} pages` : ""}{asset.duration_seconds ? ` · ${asset.duration_seconds}s` : ""}{asset.width && asset.height ? ` · ${asset.width}×${asset.height}` : ""}</small>{asset.share_url ? <a href={asset.share_url} target="_blank" rel="noreferrer">Open editable Canva design ↗</a> : <small>Standalone Canva asset · {asset.external_asset_id}</small>}</div></article>)}
                  {!selectedPost.mediaAssets.length && <p className="mediaEmpty">No creative assets attached yet. Add a Canva design link or a standalone Canva asset ID with its preview URL.</p>}
                  <div className="mediaAttachForm"><strong>Attach a Canva asset</strong><label>Asset type<select value={mediaType} onChange={(event) => setMediaType(event.target.value as MediaAsset["asset_type"])}><option value="image">Single image</option><option value="canva_design">Editable design</option><option value="carousel">3-slide carousel</option><option value="video">Short vertical video</option></select></label><label>Asset title<input value={mediaTitle} onChange={(event) => setMediaTitle(event.target.value)} placeholder="e.g. Retail stock control visual" /></label><label>Canva share URL (optional for standalone assets)<input type="url" value={mediaShareUrl} onChange={(event) => setMediaShareUrl(event.target.value)} placeholder="https://www.canva.com/design/..." /></label><label>Canva asset ID (for standalone media)<input value={mediaExternalAssetId} onChange={(event) => setMediaExternalAssetId(event.target.value)} placeholder="e.g. VAHeElI1KmE" /></label><label>Preview image URL (optional)<input type="url" value={mediaPreviewUrl} onChange={(event) => setMediaPreviewUrl(event.target.value)} placeholder="Canva-hosted preview URL" /></label>{mediaType === "carousel" && <label>Slide count<input type="number" min="3" max="3" value={mediaPageCount} onChange={(event) => setMediaPageCount(event.target.value)} /></label>}{mediaType === "video" && <><label>Duration in seconds<input type="number" min="1" max="3600" value={mediaDuration} onChange={(event) => setMediaDuration(event.target.value)} /></label><label>Actual video width<input type="number" min="1" value={mediaWidth} onChange={(event) => setMediaWidth(event.target.value)} placeholder="e.g. 768" /></label><label>Actual video height<input type="number" min="1" value={mediaHeight} onChange={(event) => setMediaHeight(event.target.value)} placeholder="e.g. 1344" /></label></>}<button className="secondaryButton" type="button" onClick={attachMedia} disabled={busy || !mediaTitle.trim() || (!mediaShareUrl.trim() && !mediaExternalAssetId.trim()) || (mediaType === "video" && (!mediaWidth || !mediaHeight || !mediaDuration)) || selectedPost.id.startsWith("new-")}>＋ Attach media</button></div>
                </section>
                <div className="approvalRow"><div><strong>Review before publishing</strong><small>Approval records your review only. It does not publish the post.</small></div><div className="approvalActions"><button className="rejectButton" onClick={rejectSelected} disabled={busy || selectedPost.id.startsWith("new-")}>Reject</button><button className="approveButton" onClick={approveSelected} disabled={busy || selectedPost.id.startsWith("new-")}>✓ Approve content</button></div></div>
                <section className="shareToApps" aria-label="Share approved content to social apps">
                  <div className="mediaHeading"><div><span className="eyebrow">MANUAL PUBLISHING</span><h3>Share to a social app</h3></div><span>{selectedPost.status === "approved" ? "Ready for your review" : "Approval required"}</span></div>
                  <p>Choose a channel to open its app or website. Clarioft copies the approved caption first; paste it into the composer, attach your creative, then publish there yourself.</p>
                  <div className="shareAppButtons">
                    {selectedPost.platforms.map((platform) => <button className="secondaryButton shareAppButton" type="button" key={platform} onClick={() => copyCaptionAndOpen(platform)} disabled={sharingPlatform !== null || selectedPost.status !== "approved" || !selectedPost.caption.trim()}><span className="shareAppIcon">{platformInitial(platform)}</span>{sharingPlatform === platform ? "Opening…" : "Copy & open " + platform}<span>↗</span></button>)}
                  </div>
                  {selectedPost.status !== "approved" && <small className="shareApprovalHint">Save your changes and approve the current revision to enable sharing.</small>}
                  <small className="shareApprovalHint">Text is copied automatically. Images and videos are not transferred by this web handoff; attach the exported media in the destination app. No post is published by this button.</small>
                </section>
              </> : <div className="emptyState"><h3>Your content library is ready.</h3><p>Create your first draft to start planning a campaign.</p><button className="primaryButton" onClick={createDraft}>＋ Create your first post</button></div>}
            </div>

            <aside className="previewColumn">
              <div className="previewPanel">
                <div className="panelHeading"><div><span className="eyebrow">LIVE PREVIEW</span><h2>Social post</h2></div><span className="previewDots">•••</span></div>
                <div className="socialCard">
                  <div className="socialHeader"><Image className="socialAvatar" src="/brand/clarioft-mark.svg" alt="Clarioft" width={31} height={31} /><div><strong>Clarioft Technologies</strong><small>Preview · {selectedPreview}</small></div><span className="previewDots">•••</span></div>
                  <p className="previewCaption">{selectedPost?.caption || "Your post caption will appear here as you write it."}</p>
                  <div className="platforms previewPlatformPicker" aria-label="Preview platform">{(selectedPost?.platforms ?? []).map((platform) => <button type="button" key={platform} className={selectedPreview === platform ? "platformSelected" : "platformButton"} onClick={() => setPreviewPlatform(platform)}>{platform}</button>)}</div>
                  {selectedCreative?.preview_url ? <div className="creativePreview"><Image src={selectedCreative.preview_url} alt={selectedCreative.title} width={640} height={640} unoptimized /></div> : <div className="previewVisual"><Image className="visualMark" src="/brand/clarioft-mark.svg" alt="Clarioft Technologies" width={38} height={38} /><strong>SIMPLIFYING BUSINESS<br />THROUGH TECHNOLOGY</strong><small>Creative preview appears here when an image or carousel is attached.</small></div>}
                  <div className="socialActions"><span>♡ Like</span><span>◯ Comment</span><span>↗ Share</span></div>
                </div>
                <p className="previewFootnote">Illustrative preview only. Final appearance varies by platform.</p>
              </div>
              <div className="workflowPanel" id="workflow"><span className="eyebrow">PUBLISHING SAFEGUARD</span><h3>Nothing goes live without you.</h3><p>Social publishing remains switched off until official account authorization, backend token protection and server-side approval checks are in place.</p><div className="disabledPublish"><span>↗</span> Publishing not connected</div></div>
            </aside>
          </section>

          <section className="libraryPanel socialConnectionsPanel" id="social-connections">
            <div className="panelHeading"><div><span className="eyebrow">OFFICIAL PLATFORM AUTHORISATION</span><h2>Social account connections</h2><p>Connect business-owned accounts through each platform&apos;s official developer authorisation. This status panel does not accept passwords or access tokens.</p></div><span className="draftBadge">PUBLISHING OFF</span></div>
            <div className="socialProviderGrid">
              {(socialConnections?.providers ?? platforms.map((platform) => ({ platform, oauth_configured: false, connection_count: 0, connect_enabled: false, status: "checking", required_environment: [] }))).map((provider) => <article className="socialProviderCard" key={provider.platform}><div className="socialProviderTop"><strong>{provider.platform}</strong><span>{provider.connection_count ? provider.connection_count + " linked" : "Not connected"}</span></div><p>{provider.oauth_configured ? "Developer app credentials detected. OAuth flow still needs implementation and provider review." : "Developer app credentials and callback setup are still required."}</p><small>{provider.status === "ready_for_oauth_implementation" ? "Configuration detected · Connection flow pending" : "Setup required · Connection unavailable"}</small><a className="developerPortalLink" href={provider.platform === "Facebook" || provider.platform === "Instagram" ? "https://developers.facebook.com/apps/" : provider.platform === "LinkedIn" ? "https://www.linkedin.com/developers/apps" : "https://developers.tiktok.com/"} target="_blank" rel="noreferrer">Open {provider.platform === "Facebook" || provider.platform === "Instagram" ? "Meta" : provider.platform} developer portal ↗</a><button className="secondaryButton" type="button" disabled>Connect account (OAuth setup pending)</button></article>)}
            </div>
            <p className="previewFootnote">{socialConnections?.message ?? "Checking platform connection status…"}</p>
          </section>

          <details className="libraryPanel analyticsPanel optionalPanel" id="analytics">
            <summary className="optionalSummary"><span><small>WEEKLY REVIEW</small><strong>Performance & learning</strong></span><span className="summaryHint">Open to import results and review metrics</span></summary>
            <div className="panelHeading"><div><span className="eyebrow">CAMPAIGN INTELLIGENCE</span><h2>Performance & learning</h2><p>Measure meaningful outcomes across channels and improve the next campaign using verified results.</p></div><span className="draftBadge">{analyticsReadiness?.enabled ? "CONNECTED" : "NOT CONNECTED"}</span></div>
            <div className="analyticsStatus"><div><span className="analyticsStatusDot" /><div><strong>{analyticsReadiness?.message ?? "Checking analytics readiness…"}</strong><small>{analyticsReadiness?.storage_ready ? "Analytics storage configured." : "No analytics records are stored. No figures are estimated or fabricated."}</small></div></div></div>
            <div className="analyticsImportPanel">
              <div><strong>Import verified platform metrics</strong><small>Download the report from Meta Business Suite, LinkedIn Page Analytics or TikTok Studio, then map its aggregate figures into the Clarioft CSV template. Raw provider exports may use different column names.</small></div>
              <div className="analyticsImportControls">
                <a className="analyticsTemplateLink" href="data:text/csv;charset=utf-8,post_id%2Cplatform%2Cmetric_name%2Cmetric_value%2Creporting_date%0A" download="clarioft-analytics-template.csv">Download CSV template</a>
                <input key={analyticsFile?.name ?? "analytics-empty"} type="file" accept=".csv,text/csv" aria-label="Choose analytics CSV file" onChange={(event) => setAnalyticsFile(event.target.files?.[0] ?? null)} />
                <button className="secondaryButton" type="button" onClick={importAnalyticsCsv} disabled={!analyticsFile || !analyticsReadiness?.storage_ready || analyticsImportBusy}>{analyticsImportBusy ? "Importing…" : "Import metrics"}</button>
              </div>
              <details className="analyticsPostReferences">
                <summary>View saved post IDs for your CSV</summary>
                <div>{posts.map((post) => <p key={post.id}><strong>{post.title}</strong><code>{post.id}</code><small>{post.platforms.join(", ")}</small></p>)}</div>
              </details>
              {analyticsFile && <small className="analyticsSelectedFile">Selected: {analyticsFile.name} · {(analyticsFile.size / 1024).toFixed(1)} KB</small>}
              {analyticsImportMessage && <p className="analyticsImportMessage" role="status">{analyticsImportMessage}</p>}
            </div>
            <div className="analyticsTableWrap">
              <div className="analyticsTableHeading"><strong>Imported performance data</strong><span>{analyticsSummary.length} reported metric groups</span></div>
              {analyticsSummary.length ? <table className="analyticsTable"><thead><tr><th>Reporting date</th><th>Platform</th><th>Metric</th><th>Total</th></tr></thead><tbody>{analyticsSummary.slice(0, 30).map((row, index) => <tr key={row.reporting_date + "-" + row.platform + "-" + row.metric + "-" + index}><td>{row.reporting_date}</td><td>{row.platform}</td><td>{row.metric.replaceAll("_", " ")}</td><td>{row.total.toLocaleString()}</td></tr>)}</tbody></table> : <p className="analyticsEmpty">No imported metrics yet. Import an official platform export to populate this report. Empty data is shown as empty—not as zero performance.</p>}
            </div>
            <div className="analyticsFooter"><div><strong>Available sources</strong><small>Meta Business Suite · LinkedIn Page Analytics · TikTok Studio exports</small></div><span>Manual CSV ingestion active · Direct provider APIs pending</span></div>
            <p className="previewFootnote">Next learning loop: compare platform-specific content against reach, engagement and qualified enquiries. Treat small samples cautiously and record unavailable metrics separately from zero.</p>
          </details>

          <details className="libraryPanel optionalPanel" id="library">
            <summary className="optionalSummary"><span><small>REFERENCE</small><strong>Saved content library · {posts.length} items</strong></span><span className="summaryHint">Open to find an earlier post</span></summary>
            <div className="panelHeading"><div><span className="eyebrow">YOUR CONTENT</span><h2>Draft library</h2></div><span className="libraryCount">{posts.length} items</span></div>
            <div className="postList">
              {posts.map((post) => <button type="button" key={post.id} className={post.id === selectedId ? "postRowActive" : "postRow"} onClick={() => selectPost(post.id)}><span className="postType">{post.mediaAssets.length ? "▧" : "Aa"}</span><span className="postInfo"><strong>{post.title || "Untitled post"}</strong><small>{post.campaign || "Unassigned campaign"} · {post.platforms.join(", ")} · {post.mediaAssets.length} media</small></span><span className={post.status === "approved" ? "approvedStatus" : post.status === "rejected" ? "rejectedStatus" : "draftStatus"}>{post.status}</span><span className="rowArrow">↗</span></button>)}
              {!posts.length && <p className="previewFootnote">No saved posts yet. Create a draft to begin.</p>}
            </div>
          </details>
          <footer className="footer"><span>CLARIOFT TECHNOLOGIES</span><span>MARKETING STUDIO · CONNECTED WORKSPACE</span></footer>
        </div>
      </main>
    </div>
  );
}
