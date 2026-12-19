/**
 * Demo content that keeps the portal looking alive while real activity is low.
 *
 * - Shown only in the browser; never written to Supabase, so admin views,
 *   counts and real member posts are unaffected.
 * - Every item is labeled "Sample" in the UI and cannot be edited, liked or replied to.
 * - Samples only "top up" a list: once there are SAMPLE_TOP_UP_LIMIT or more real
 *   items, samples disappear automatically. Set SHOW_SAMPLE_CONTENT to false
 *   to turn them off everywhere.
 */

export const SHOW_SAMPLE_CONTENT = true;
export const SAMPLE_TOP_UP_LIMIT = 4;

export const SAMPLE_ID_PREFIX = "sample-";

export function isSampleId(id: string): boolean {
    return id.startsWith(SAMPLE_ID_PREFIX);
}

export function shouldShowSamples(realCount: number): boolean {
    return SHOW_SAMPLE_CONTENT && realCount < SAMPLE_TOP_UP_LIMIT;
}

export type SampleProject = {
    id: string;
    created_by: string;
    title: string;
    body: string;
    status: "approved";
    metadata: {
        author_name: string;
        tech_stack: string[];
        is_sample: true;
    };
    created_at: string;
};

export const SAMPLE_PROJECTS: SampleProject[] = [
    {
        id: `${SAMPLE_ID_PREFIX}project-retail-dashboard`,
        created_by: "",
        title: "Karachi Retail Sales Dashboard",
        body: "An interactive dashboard tracking monthly sales, top product categories and regional performance for a mid-size retail chain, with drill-downs by city and store.",
        status: "approved",
        metadata: {
            author_name: "Sana Malik",
            tech_stack: ["Power BI", "SQL", "DAX", "Excel"],
            is_sample: true
        },
        created_at: "2026-12-12T10:00:00.000Z"
    },
    {
        id: `${SAMPLE_ID_PREFIX}project-air-quality`,
        created_by: "",
        title: "Lahore Air Quality Analysis",
        body: "A SQL and Python portfolio project that cleans two years of public AQI readings, finds seasonal smog patterns and visualises the worst-affected neighbourhoods.",
        status: "approved",
        metadata: {
            author_name: "Hira Qureshi",
            tech_stack: ["Python", "Pandas", "PostgreSQL", "Matplotlib", "Jupyter"],
            is_sample: true
        },
        created_at: "2026-12-08T10:00:00.000Z"
    },
    {
        id: `${SAMPLE_ID_PREFIX}project-urdu-sentiment`,
        created_by: "",
        title: "Roman Urdu Sentiment Mini App",
        body: "A lightweight AI/ML app that classifies Roman Urdu product reviews as positive, neutral or negative, with a simple web interface for trying new sentences.",
        status: "approved",
        metadata: {
            author_name: "Maryam Shah",
            tech_stack: ["Python", "scikit-learn", "NLP", "Streamlit"],
            is_sample: true
        },
        created_at: "2026-12-03T10:00:00.000Z"
    },
    {
        id: `${SAMPLE_ID_PREFIX}project-mentor-matcher`,
        created_by: "",
        title: "Mentorship Matcher",
        body: "A web app that pairs new alumnae with mentors based on skills, city and career goals, and sends a friendly first-meeting checklist to both.",
        status: "approved",
        metadata: {
            author_name: "Areeba Khan",
            tech_stack: ["React", "TypeScript", "Supabase", "Tailwind CSS"],
            is_sample: true
        },
        created_at: "2026-11-28T10:00:00.000Z"
    }
];

export type SampleThread = {
    id: string;
    title: string;
    body: string;
    author: string;
    role: string;
    category: "Peer Q&A" | "Discussion";
    likes: number;
    replies: { id: string; author: string; text: string }[];
    created_at: string;
};

export const SAMPLE_THREADS: SampleThread[] = [
    {
        id: `${SAMPLE_ID_PREFIX}thread-analyst-interview`,
        title: "How did you prepare for your first data analyst interview?",
        body: "I have an interview next week for a junior data analyst role. Which SQL topics and case-study questions came up for you, and how did you practise?",
        author: "Fatima Noor",
        role: "Data Analytics Alumna",
        category: "Peer Q&A",
        likes: 12,
        replies: [
            { id: `${SAMPLE_ID_PREFIX}reply-1`, author: "Sana Malik", text: "Joins, GROUP BY and window functions came up every time. Practise explaining your thinking out loud." },
            { id: `${SAMPLE_ID_PREFIX}reply-2`, author: "Ayesha Raza", text: "Bring one portfolio project you can walk through end to end. It made the conversation much easier." }
        ],
        created_at: "2026-12-14T09:30:00.000Z"
    },
    {
        id: `${SAMPLE_ID_PREFIX}thread-bi-tool`,
        title: "Power BI or Tableau for a first portfolio?",
        body: "Most local job posts mention Power BI, but many tutorials use Tableau. Which one did you start with, and did it matter to employers?",
        author: "Zainab Ahmed",
        role: "Alumni Member",
        category: "Peer Q&A",
        likes: 7,
        replies: [
            { id: `${SAMPLE_ID_PREFIX}reply-3`, author: "Hira Qureshi", text: "Power BI helped me in Pakistan-based roles. The concepts transfer, so pick one and finish a project." }
        ],
        created_at: "2026-12-11T14:00:00.000Z"
    },
    {
        id: `${SAMPLE_ID_PREFIX}thread-sql-circle`,
        title: "Weekly SQL practice circle: who wants to join?",
        body: "Starting a Saturday evening session to solve two SQL problems together and review each other's queries. Beginners are very welcome.",
        author: "Maryam Shah",
        role: "Study Circle Host",
        category: "Discussion",
        likes: 15,
        replies: [
            { id: `${SAMPLE_ID_PREFIX}reply-4`, author: "Areeba Khan", text: "Count me in! Could we also cover CTEs one week?" },
            { id: `${SAMPLE_ID_PREFIX}reply-5`, author: "Fatima Noor", text: "Joining from Islamabad. Thank you for organising this." }
        ],
        created_at: "2026-12-09T18:00:00.000Z"
    },
    {
        id: `${SAMPLE_ID_PREFIX}thread-remote-work`,
        title: "Tips for working remotely with international teams",
        body: "Sharing what helped me in my first remote role: overlapping hours, written updates at the end of each day, and asking for feedback early. What has worked for you?",
        author: "Ayesha Raza",
        role: "Software Engineer",
        category: "Discussion",
        likes: 9,
        replies: [
            { id: `${SAMPLE_ID_PREFIX}reply-6`, author: "Zainab Ahmed", text: "Async video walkthroughs saved me so many meetings." }
        ],
        created_at: "2026-12-05T11:00:00.000Z"
    }
];
