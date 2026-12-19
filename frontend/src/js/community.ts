import { supabase } from "../lib/supabaseClient";
import { hydratePortalHeader, safeHttpUrl } from "../lib/portalData";

export type CommunityTab =
  | "feed"
  | "study_circles"
  | "qa"
  | "showcase"
  | "company_safety";

export interface CommunityPost {
  id: string;
  author_name: string;
  tab_category: CommunityTab;
  title?: string | null;
  body: string;
  tags?: string[];
  company_name?: string | null;
  safety_rating?: number | null;
  project_link?: string | null;
  cover_image_url?: string | null;
  track_focus?: string | null;
  upvotes: number;
  created_at: string;
}

export interface FeatureIdea {
  id: string;
  idea_text: string;
  votes: number;
}

const LOCAL_POSTS_KEY = "at_community_posts_v1";
const LOCAL_IDEAS_KEY = "at_feature_ideas_v1";
const LOCAL_REPORTS_KEY = "at_content_reports_v1";

const TAB_MAP: Array<{ label: string; key: CommunityTab }> = [
  { label: "Discussions / Feed", key: "feed" },
  { label: "Study Circles", key: "study_circles" },
  { label: "Peer Q&A", key: "qa" },
  { label: "Project Showcase", key: "showcase" },
  { label: "Company Safety", key: "company_safety" },
];

const STARTER_POSTS: Record<CommunityTab, CommunityPost[]> = {
  feed: [
    {
      id: "seed-feed-1",
      author_name: "AuratTech Alumni Circle",
      tab_category: "feed",
      title: "Welcome to the Community Feed",
      body: "Share milestones, study wins, interview prep notes, or ask peers for feedback here.",
      tags: ["Community", "Wins"],
      upvotes: 4,
      created_at: new Date().toISOString(),
    },
    {
      id: "seed-feed-2",
      author_name: "AuratTech Career Circle",
      tab_category: "feed",
      title: "Portfolio Review Circle",
      body: "A new peer review circle is open for portfolio case studies, resumes, and interview preparation.",
      tags: ["Career", "Portfolio"],
      upvotes: 8,
      created_at: new Date().toISOString(),
    },
    {
      id: "seed-feed-3",
      author_name: "AuratTech Mentorship Team",
      tab_category: "feed",
      title: "September Community Check-In",
      body: "Share your latest milestone and connect with an alumna who can help with your next career step.",
      tags: ["Mentorship", "Community"],
      upvotes: 6,
      created_at: new Date().toISOString(),
    },
  ],
  study_circles: [
    {
      id: "seed-circle-1",
      author_name: "Data & SQL Circle",
      tab_category: "study_circles",
      title: "SQL Joins, Dashboards & Case Studies",
      body: "Weekly peer practice solving real business & analytics datasets together.",
      tags: ["SQL", "Data Analytics"],
      upvotes: 3,
      created_at: new Date().toISOString(),
    },
  ],
  qa: [
    {
      id: "seed-qa-1",
      author_name: "Peer Q&A Thread",
      tab_category: "qa",
      title: "How do you structure portfolio case studies for recruiters?",
      body: "Post your question or share tips on problem statement, cleaning steps, and outcomes.",
      tags: ["Portfolio", "Career"],
      upvotes: 2,
      created_at: new Date().toISOString(),
    },
  ],
  showcase: [
    {
      id: "seed-show-1",
      author_name: "Alumni Project Hub",
      tab_category: "showcase",
      title: "Analytics & Community Dashboards",
      body: "Share your project summary, tools used, and open roles if you want a skill-share teammate.",
      tags: ["Projects", "Skill-Share"],
      upvotes: 5,
      created_at: new Date().toISOString(),
    },
  ],
  company_safety: [
    {
      id: "seed-safe-1",
      author_name: "Verified Alumna Review",
      tab_category: "company_safety",
      title: "Workplace Safety & Support Check-In",
      body: "Rate workplaces on respectful culture, clear boundaries, mentorship, and growth support.",
      tags: ["Safety", "Culture"],
      company_name: "Sample Tech Team",
      safety_rating: 5,
      upvotes: 4,
      created_at: new Date().toISOString(),
    },
  ],
};

function readLocal<T>(key: string): T[] {
  try {
    return JSON.parse(localStorage.getItem(key) || "[]") as T[];
  } catch {
    return [];
  }
}

function writeLocal<T>(key: string, items: T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function fetchPostsByTab(tab: CommunityTab): Promise<CommunityPost[]> {
  const { data, error } = await supabase
    .from("portal_content")
    .select("id, title, body, metadata, created_at")
    .eq("type", "community_post")
    .eq("status", "published")
    .order("created_at", { ascending: false });

  if (!error && Array.isArray(data)) {
    return data
      .filter((row) => row.metadata?.tab_category === tab)
      .map((row) => ({
        id: String(row.id),
        author_name: String(row.metadata?.author_name || "AuratTech Alumna"),
        tab_category: tab,
        title: String(row.title || ""),
        body: String(row.body || ""),
        tags: Array.isArray(row.metadata?.tags) ? row.metadata.tags.map(String) : [],
        company_name: typeof row.metadata?.company_name === "string" ? row.metadata.company_name : null,
        safety_rating: typeof row.metadata?.safety_rating === "number" ? row.metadata.safety_rating : null,
        project_link: typeof row.metadata?.project_link === "string" ? row.metadata.project_link : null,
        cover_image_url: typeof row.metadata?.cover_image_url === "string" ? row.metadata.cover_image_url : null,
        track_focus: typeof row.metadata?.track_focus === "string" ? row.metadata.track_focus : null,
        upvotes: 0,
        created_at: String(row.created_at),
      }));
  }

  const localPosts = readLocal<CommunityPost>(LOCAL_POSTS_KEY).filter((p) => p.tab_category === tab);
  return localPosts.length ? localPosts : STARTER_POSTS[tab];
}

export async function createCommunityPost(
  payload: Omit<CommunityPost, "id" | "upvotes" | "created_at">
): Promise<CommunityPost> {
  const { data: userRes } = await supabase.auth.getUser();
  const { data, error } = await supabase
    .from("portal_content")
    .insert({
      type: "community_post",
      created_by: userRes?.user?.id,
      title: payload.title || `${payload.author_name}'s Update`,
      body: payload.body,
      status: "published",
      metadata: {
        tab_category: payload.tab_category,
        author_name: payload.author_name,
        tags: payload.tags || [],
        company_name: payload.company_name || null,
        safety_rating: payload.safety_rating ?? null,
        project_link: payload.project_link || null,
        cover_image_url: payload.cover_image_url || null,
        track_focus: payload.track_focus || null,
      },
    })
    .select("id, title, body, created_at")
    .single();

  if (!error && data) {
    return data as CommunityPost;
  }

  const fallback: CommunityPost = {
    ...payload,
    id: crypto.randomUUID(),
    upvotes: 0,
    created_at: new Date().toISOString(),
  };
  const existing = readLocal<CommunityPost>(LOCAL_POSTS_KEY);
  writeLocal(LOCAL_POSTS_KEY, [fallback, ...existing]);
  return fallback;
}

export async function fetchFeatureIdeas(): Promise<FeatureIdea[]> {
  const { data, error } = await supabase
    .from("portal_content")
    .select("id, title, metadata")
    .eq("type", "feature_suggestion")
    .eq("status", "published")
    .order("created_at", { ascending: false });

  if (!error && Array.isArray(data)) {
    const liveIdeas = data.map((row) => ({
      id: String(row.id),
      idea_text: String(row.title || ""),
      votes: typeof row.metadata?.votes === "number" ? row.metadata.votes : 1,
    })).sort((a, b) => b.votes - a.votes);
    if (liveIdeas.length) return liveIdeas;
  }
  const localIdeas = readLocal<FeatureIdea>(LOCAL_IDEAS_KEY);
  if (localIdeas.length) return localIdeas;
  return [
    { id: "seed-idea-1", idea_text: "Add a mentor matching calendar", votes: 12 },
    { id: "seed-idea-2", idea_text: "Create monthly project showcase challenges", votes: 9 },
    { id: "seed-idea-3", idea_text: "Add saved filters for opportunities", votes: 7 },
  ];
}

export async function createFeatureIdea(ideaText: string): Promise<FeatureIdea> {
  const { data: userRes } = await supabase.auth.getUser();
  const { data, error } = await supabase
    .from("portal_content")
    .insert({
      type: "feature_suggestion",
      created_by: userRes?.user?.id,
      title: ideaText.trim(),
      body: ideaText.trim(),
      status: "published",
      metadata: { votes: 1 },
    })
    .select("id")
    .single();

  if (!error && data) {
    return { id: String(data.id), idea_text: ideaText.trim(), votes: 1 };
  }

  const fallback: FeatureIdea = {
    id: crypto.randomUUID(),
    idea_text: ideaText.trim(),
    votes: 1,
  };
  const existing = readLocal<FeatureIdea>(LOCAL_IDEAS_KEY);
  writeLocal(LOCAL_IDEAS_KEY, [fallback, ...existing]);
  return fallback;
}

export async function upvoteFeatureIdea(idea: FeatureIdea): Promise<number> {
  const nextVotes = idea.votes + 1;
  const { data, error } = await supabase
    .from("portal_content")
    .select("metadata")
    .eq("id", idea.id)
    .single();
  if (!error && data) {
    const metadata = (data.metadata || {}) as Record<string, unknown>;
    const { error: updateError } = await supabase
      .from("portal_content")
      .update({ metadata: { ...metadata, votes: nextVotes } })
      .eq("id", idea.id);
    if (!updateError) return nextVotes;
  }

  if (error) {
    const list = readLocal<FeatureIdea>(LOCAL_IDEAS_KEY).map((item) =>
      item.id === idea.id ? { ...item, votes: nextVotes } : item
    );
    writeLocal(LOCAL_IDEAS_KEY, list);
  }
  return nextVotes;
}

export async function reportCommunityPost(
  postId: string,
  reason = "Reported by community member"
): Promise<void> {
  if (!postId || postId.startsWith("seed-")) return;
  const { data: userRes } = await supabase.auth.getUser();
  const canonicalResult = await supabase.from("content_reports").insert({
    content_id: postId,
    reporter_id: userRes?.user?.id ?? null,
    reason,
  });
  let error = canonicalResult.error;
  if (error?.code === "42703") {
    const legacyResult = await supabase.from("content_reports").insert({
      post_id: postId,
      reporter_id: userRes?.user?.id ?? null,
      reason,
    });
    error = legacyResult.error;
  }

  if (error) {
    if (error.code === "42703" || error.code === "PGRST204") {
      const reports = readLocal<Record<string, unknown>>(LOCAL_REPORTS_KEY);
      reports.push({ postId, reason, createdAt: new Date().toISOString() });
      writeLocal(LOCAL_REPORTS_KEY, reports);
      return;
    }
    throw new Error(error.message);
  }
}

export async function initCommunitySection(): Promise<void> {
  void hydratePortalHeader();
  const updatesListEl = document.querySelector<HTMLElement>(
    "#recentUpdatesList, #feedList, [data-community-list], .recent-updates-list"
  );
  const ideasListEl = document.querySelector<HTMLElement>(
    "#featureIdeasList, [data-ideas-list], .feature-ideas-list"
  );
  const postTextarea = document.querySelector<HTMLTextAreaElement>(
    '#communityPostInput, textarea[placeholder*="community"], textarea[placeholder*="know"]'
  );
  const postBtn = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find((btn) =>
    btn.textContent?.toLowerCase().includes("post to community")
  );
  const ideaInput = document.querySelector<HTMLInputElement>(
    '#featureIdeaInput, input[placeholder*="AuratTech"], input[placeholder*="idea"]'
  );
  const addIdeaBtn = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find((btn) =>
    btn.textContent?.toLowerCase().includes("add idea")
  );

  let activeTab: CommunityTab = "feed";
  let currentUserName = "AuratTech Alumna";

  const { data: userRes } = await supabase.auth.getUser();
  if (userRes?.user) {
    const { data: prof } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", userRes.user.id)
      .maybeSingle();
    currentUserName =
      prof?.full_name?.trim() ||
      String(userRes.user.user_metadata?.full_name || "").trim() ||
      userRes.user.email?.split("@")[0] ||
      "AuratTech Alumna";
  }

  async function renderProjects(): Promise<void> {
    const projectList = document.querySelector<HTMLElement>("#projectList");
    const mySubmissions = document.querySelector<HTMLElement>("#myProjectSubmissions");
    if (projectList) {
      const { data, error } = await supabase
        .from("portal_content")
        .select("id, title, body, metadata, created_at")
        .eq("type", "project")
        .eq("status", "approved")
        .order("created_at", { ascending: false });

      if (error) {
        projectList.innerHTML = `<div class="feature-item"><p>${escapeHtml(error.message)}</p></div>`;
      } else if (!data?.length) {
        projectList.innerHTML = '<div class="feature-item"><p>No approved projects are in the showcase yet.</p></div>';
      } else {
        projectList.innerHTML = data.map((project) => {
          const metadata = (project.metadata || {}) as Record<string, unknown>;
          const author = typeof metadata.author_name === "string" ? metadata.author_name : "AuratTech Alumna";
          const liveLinkValue = typeof metadata.live_link === "string" ? metadata.live_link : "";
          const githubLinkValue = typeof metadata.github_link === "string" ? metadata.github_link : "";
          const coverValue = typeof metadata.cover_image_url === "string" ? metadata.cover_image_url : "";
          const liveLink = safeHttpUrl(liveLinkValue) ? liveLinkValue : "";
          const githubLink = safeHttpUrl(githubLinkValue) ? githubLinkValue : "";
          const cover = safeHttpUrl(coverValue) ? coverValue : "";
          const techStack = Array.isArray(metadata.tech_stack)
            ? metadata.tech_stack.map(String).filter(Boolean)
            : typeof metadata.tech_stack === "string"
              ? metadata.tech_stack.split(",").map(value => value.trim()).filter(Boolean)
              : [];
          return `
            <article class="at-post-card project-showcase-card" data-project-id="${escapeHtml(String(project.id))}">
              ${cover ? `<div class="project-cover-image" role="img" aria-label="${escapeHtml(String(project.title || "Project"))} cover" style="background-image:url('${escapeHtml(cover)}')"></div>` : ""}
              <div class="project-card-content">
                <div class="at-post-heading"><strong>${escapeHtml(String(project.title || "Alumni Project"))}</strong></div>
                <p class="at-post-body">${escapeHtml(String(project.body || ""))}</p>
                ${techStack.length ? `<div class="feature-tags">${techStack.map(tag => `<span>${escapeHtml(tag)}</span>`).join("")}</div>` : ""}
                <span class="feature-meta project-submitter">Submitted by ${escapeHtml(author)}</span>
              </div>
              <div class="project-card-actions">
                ${liveLink ? `<a class="feature-button secondary" href="${escapeHtml(liveLink)}" target="_blank" rel="noopener noreferrer">View Live</a>` : ""}
                ${githubLink ? `<a class="feature-button secondary" href="${escapeHtml(githubLink)}" target="_blank" rel="noopener noreferrer">GitHub</a>` : ""}
              </div>
            </article>
          `;
        }).join("");
      }
    }

    if (mySubmissions && userRes?.user) {
      const { data, error } = await supabase
        .from("portal_content")
        .select("id, title, body, status, metadata, created_at")
        .eq("type", "project")
        .eq("created_by", userRes.user.id)
        .order("created_at", { ascending: false });

      if (error) {
        mySubmissions.innerHTML = `<div class="feature-item"><p>${escapeHtml(error.message)}</p></div>`;
      } else if (!data?.length) {
        mySubmissions.innerHTML = '<div class="feature-item"><p>You have not submitted a project yet.</p></div>';
      } else {
        mySubmissions.innerHTML = data.map((project) => `
          <article class="feature-item my-project-item">
            <div><h3>${escapeHtml(String(project.title))}</h3><p>${escapeHtml(String(project.body))}</p></div>
            <span class="feature-status ${escapeHtml(String(project.status))}">${escapeHtml(String(project.status))}</span>
          </article>
        `).join("");
      }
    }
  }

  async function renderTabPosts(tab: CommunityTab): Promise<void> {
    if (tab === "showcase") {
      await renderProjects();
      return;
    }
    const dbPosts = await fetchPostsByTab(tab);
    const posts = dbPosts.length ? dbPosts : STARTER_POSTS[tab];
    const listByTab: Record<CommunityTab, string> = {
      feed: "#feedList",
      study_circles: "#studyCircleList",
      qa: "#qaPreviewList",
      showcase: "#projectList",
      company_safety: "#safetyPreviewList",
    };
    const target = document.querySelector<HTMLElement>(listByTab[tab]) || updatesListEl;
    if (!target) return;

    target.innerHTML = posts
      .map(
        (post) => `
        <div class="at-post-card" data-post-id="${escapeHtml(post.id)}">
          ${post.cover_image_url ? `<div class="project-cover-image" role="img" aria-label="${escapeHtml(post.title || "Project")} cover" style="background-image:url('${escapeHtml(post.cover_image_url)}')"></div>` : ""}
          <div class="at-post-heading">
            <strong>${escapeHtml(post.title || post.author_name)}</strong>
            <span>${escapeHtml(post.author_name)}${post.safety_rating ? ` · ${post.safety_rating}/5 Safety` : ""}</span>
          </div>
          <p class="at-post-body">${escapeHtml(post.body)}</p>
          ${post.track_focus ? `<span class="feature-meta">Track / cluster: ${escapeHtml(post.track_focus)}</span>` : ""}
          ${post.project_link ? `<a class="feature-button secondary" href="${escapeHtml(post.project_link)}" target="_blank" rel="noopener noreferrer">Open Project</a>` : ""}
          ${post.tags?.length ? `<div class="feature-tags">${post.tags.map(tag => `<span>${escapeHtml(tag)}</span>`).join("")}</div>` : ""}
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:8px;">
            <button type="button" class="at-report-post-btn" data-report-id="${escapeHtml(post.id)}" style="background:transparent;border:1px solid #e5c6d4;color:#9e1b3b;border-radius:999px;padding:3px 10px;font-size:0.74rem;cursor:pointer;">Report</button>
          </div>
        </div>
      `
      )
      .join("");

    target.querySelectorAll<HTMLButtonElement>(".at-report-post-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const postId = btn.dataset.reportId || "";
        try {
          await reportCommunityPost(postId);
          btn.textContent = "Reported";
          btn.disabled = true;
        } catch (error) {
          btn.textContent = error instanceof Error ? error.message : "Could not submit report.";
          btn.disabled = false;
        }
      });
    });
  }

  async function renderIdeas(): Promise<void> {
    if (!ideasListEl) return;
    const ideas: FeatureIdea[] = await fetchFeatureIdeas();
    if (!ideas.length) {
      ideasListEl.innerHTML =
        '<div style="padding:12px 14px;border:1px solid #eadcf0;border-radius:12px;background:#fff;margin-top:10px;color:#6e5a7c;font-size:0.86rem;">No ideas yet. Add the first suggestion for the portal.</div>';
      return;
    }

    ideasListEl.innerHTML = ideas
      .map(
        (idea) => `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 14px;border:1px solid #eadcf0;border-radius:12px;background:#fff;margin-top:10px;">
          <span style="font-size:0.86rem;color:#2a1d35;">${escapeHtml(idea.idea_text)}</span>
          <button type="button" class="at-upvote-btn" data-idea-id="${escapeHtml(idea.id)}" data-votes="${idea.votes}" style="background:#fdf5f7;border:1px solid #e2b8ce;color:#4a1c6b;border-radius:999px;padding:4px 10px;font-size:0.76rem;font-weight:600;cursor:pointer;white-space:nowrap;">▲ ${idea.votes}</button>
        </div>
      `
      )
      .join("");

    ideasListEl.querySelectorAll<HTMLButtonElement>(".at-upvote-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.ideaId || "";
        const currentVotes = Number(btn.dataset.votes || 1);
        const text = btn.parentElement?.querySelector("span")?.textContent || "";
        const nextVotes = await upvoteFeatureIdea({ id, idea_text: text, votes: currentVotes });
        btn.dataset.votes = String(nextVotes);
        btn.textContent = `▲ ${nextVotes}`;
      });
    });
  }

  const studyForm = document.querySelector<HTMLFormElement>("#studyCircleForm");
  studyForm?.addEventListener("submit", async event => {
    event.preventDefault();
    const topic = (document.querySelector<HTMLInputElement>("#studyTopic")?.value || "").trim();
    const track = (document.querySelector<HTMLInputElement>("#studyTrack")?.value || "").trim();
    const notes = (document.querySelector<HTMLTextAreaElement>("#studyNotes")?.value || "").trim();
    if (!topic || !notes) return;
    await createCommunityPost({
      author_name: currentUserName,
      tab_category: "study_circles",
      title: topic,
      body: notes,
      tags: track ? [track] : ["Study Circle"],
      track_focus: track || null,
    });
    studyForm.reset();
    await renderTabPosts("study_circles");
  });

  const qaForm = document.querySelector<HTMLFormElement>("#qaForm");
  qaForm?.addEventListener("submit", async event => {
    event.preventDefault();
    const title = (document.querySelector<HTMLInputElement>("#qaTitle")?.value || "").trim();
    const details = (document.querySelector<HTMLTextAreaElement>("#qaDetails")?.value || "").trim();
    const tags = (document.querySelector<HTMLInputElement>("#qaTags")?.value || "")
      .split(",").map(tag => tag.trim()).filter(Boolean);
    if (!title || !details) return;
    await createCommunityPost({
      author_name: currentUserName,
      tab_category: "qa",
      title,
      body: details,
      tags,
    });
    qaForm.reset();
    await renderTabPosts("qa");
  });

  const projectForm = document.querySelector<HTMLFormElement>("#projectForm");
  projectForm?.addEventListener("submit", async event => {
    event.preventDefault();
    const title = (document.querySelector<HTMLInputElement>("#projectTitle")?.value || "").trim();
    const projectLink = (document.querySelector<HTMLInputElement>("#projectLink")?.value || "").trim();
    const liveLink = (document.querySelector<HTMLInputElement>("#projectLiveLink")?.value || "").trim();
    const coverImageUrl = (document.querySelector<HTMLInputElement>("#projectCover")?.value || "").trim();
    const summary = (document.querySelector<HTMLTextAreaElement>("#projectDescription")?.value || "").trim();
    const techStack = (document.querySelector<HTMLInputElement>("#projectTechStack")?.value || "")
      .split(",").map(value => value.trim()).filter(Boolean);
    const message = document.querySelector<HTMLElement>("#projectSubmissionMessage");
    if (!title || (!projectLink && !liveLink) || !summary || !techStack.length) {
      if (message) message.textContent = "Add a project title, summary, tech stack, and at least one project link.";
      return;
    }
    if (
      (liveLink && !safeHttpUrl(liveLink)) ||
      (projectLink && !safeHttpUrl(projectLink)) ||
      (coverImageUrl && !safeHttpUrl(coverImageUrl))
    ) {
      if (message) message.textContent = "Use valid HTTP or HTTPS URLs for project and cover links.";
      return;
    }
    if (!userRes?.user) {
      if (message) message.textContent = "Sign in again before submitting a project.";
      return;
    }
    const { error } = await supabase.from("portal_content").insert({
      type: "project",
      created_by: userRes.user.id,
      title,
      body: summary,
      status: "pending",
      metadata: {
        author_name: currentUserName,
        live_link: liveLink || null,
        github_link: projectLink || null,
        cover_image_url: coverImageUrl || null,
        tech_stack: techStack,
      },
    });
    if (error) {
      if (message) message.textContent = error.message;
      return;
    }
    projectForm.reset();
    if (message) message.textContent = "Project submitted! It is pending Admin approval.";
    await renderProjects();
  });

  const safetyForm = document.querySelector<HTMLFormElement>("#companySafetyForm");
  safetyForm?.addEventListener("submit", async event => {
    event.preventDefault();
    const companyName = (document.querySelector<HTMLInputElement>("#companySafetyName")?.value || "").trim();
    const notes = (document.querySelector<HTMLTextAreaElement>("#companySafetyNotes")?.value || "").trim();
    const rating = Number(document.querySelector<HTMLSelectElement>("#companySafetyRating")?.value || "5");
    if (!companyName || !notes) return;
    await createCommunityPost({
      author_name: "Anonymous Alumna",
      tab_category: "company_safety",
      title: `${companyName} Workplace Safety Note`,
      body: notes,
      tags: ["Safety", "Culture"],
      company_name: companyName,
      safety_rating: rating,
    });
    safetyForm.reset();
    await renderTabPosts("company_safety");
  });

  const tabButtons = Array.from(
    document.querySelectorAll<HTMLElement>('button, [role="tab"], a')
  ).filter((el) => TAB_MAP.some((t) => el.textContent?.trim() === t.label));

  tabButtons.forEach((btn) => {
    btn.addEventListener("click", async (event) => {
      const matched = TAB_MAP.find((t) => btn.textContent?.trim() === t.label);
      if (!matched) return;
      event.preventDefault();
      activeTab = matched.key;

      tabButtons.forEach((b) => {
        const isActive = b.textContent?.trim() === matched.label;
        b.classList.toggle("active", isActive);
        b.setAttribute("aria-selected", String(isActive));
      });

      document.querySelectorAll<HTMLElement>("[data-community-panel]").forEach(panel => {
        const panelKey = panel.dataset.communityPanel;
        const activeKey = matched.key === "study_circles"
          ? "study"
          : matched.key === "company_safety"
            ? "safety"
            : matched.key === "showcase"
              ? "projects"
              : matched.key;
        panel.hidden = panelKey !== activeKey;
      });

      if (postTextarea) {
        postTextarea.placeholder =
          activeTab === "company_safety"
            ? "Share workplace safety, culture, or support feedback..."
            : activeTab === "qa"
              ? "Ask a question or share advice with fellow alumni..."
              : activeTab === "showcase"
                ? "Share a project link, skills used, or team collaboration note..."
                : activeTab === "study_circles"
                  ? "Start or join a study group topic..."
                  : "What would you like the community to know?";
      }

      await renderTabPosts(activeTab);
    });
  });

  postBtn?.addEventListener("click", async (event) => {
    event.preventDefault();
    const body = postTextarea?.value.trim() || "";
    if (!body) return;

    await createCommunityPost({
      author_name: currentUserName,
      tab_category: activeTab,
      title: activeTab === "company_safety" ? "Company Safety Note" : `${currentUserName}'s Update`,
      body,
      safety_rating: activeTab === "company_safety" ? 5 : null,
    });

    if (postTextarea) postTextarea.value = "";
    await renderTabPosts(activeTab);
  });

  addIdeaBtn?.addEventListener("click", async (event) => {
    event.preventDefault();
    const ideaText = ideaInput?.value.trim() || "";
    if (!ideaText) return;

    await createFeatureIdea(ideaText);
    if (ideaInput) ideaInput.value = "";
    await renderIdeas();
  });

  await Promise.all([renderTabPosts(activeTab), renderIdeas()]);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => {
    void initCommunitySection();
  });
} else {
  void initCommunitySection();
}