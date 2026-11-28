"use client";

import {
  ChangeEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { brandFont } from "../../fonts";
import { Footer, Header } from "../../updates/SiteChrome";
import { projectStatusLabel } from "../../admin/statuses";
import { getBrowserSupabase } from "../../../lib/supabase/browser";
import { customerStatusLabel, journeyStepIndex } from "../../../lib/projectJourney";
import { chatErrorMessage } from "../../../lib/chatErrors";
import {
  activityDate,
  cleanActivity,
  describeActivity,
  type ActivityRow,
} from "../../../lib/projectActivity";
import { trackerSteps } from "../../../lib/stageDates";
import { latestMessage, toPreview } from "../../../lib/messagePreview";
import { describeCustomerVersion, type CustomerQuoteVersion } from "../../../lib/quoteVersions";
import { ESTIMATES_IN_APP } from "../../../lib/siteFlags";
import PaymentCard from "./PaymentCard";
import ProductionCard from "./ProductionCard";
import ProofCard from "./ProofCard";
import ShippingCard from "./ShippingCard";
import {
  canShowThumbnail,
  downloadHref,
  fileExtension,
  formatFileSize,
} from "../../../lib/fileDisplay";

/* The tracker steps come from the shared customer journey
   (lib/projectJourney.ts), so the project page and the dashboard always agree. */
const stageIndex = journeyStepIndex;

/* Extra details only the DYE CUT LAB team sees. */
type TeamInfo = { owner: string; factory: string };

type Project = {
  id: string;
  project_number: string;
  title: string | null;
  request: string | null;
  quantity: number | null;
  product_type: string | null;
  use_type: string | null;
  status: string | null;
  artwork_status: string | null;
  size: string | null;
  closure: string | null;
  units: number | null;
  flavor_count: number | null;
  flavor_split: number | null;
  pouch_size: string | null;
  box_dimensions: string | null;
  material: string | null;
  finish: string | null;
  updated_at?: string | null;
};

type Message = {
  id?: string;
  role: "baba" | "user";
  text: string;
  created_at?: string;
};

type StoredMessage = {
  id: string;
  role: "baba" | "user";
  message: string;
  created_at: string;
};

type FileCategory =
  | "artwork"
  | "reference"
  | "production"
  | "sample"
  | "other";

type FileAnalysis = {
  id: string;
  status: "pending" | "processing" | "completed" | "failed";
  width_px: number | null;
  height_px: number | null;
  format: string | null;
  visual_summary: string | null;
  visible_text: string | null;
  artwork_type: string | null;
  production_notes: string | null;
  possible_concerns: string | null;
  recommended_next_step: string | null;
  analyzed_at: string | null;
  error_message: string | null;
};

type FilePreflightPage = {
  page: number;
  width_pt: number;
  height_pt: number;
  width_in: number;
  height_in: number;
  orientation: "portrait" | "landscape" | "square";
};

type FilePreflight = {
  id: string;
  version: string;
  status: string;
  page_count: number | null;
  consistent_page_size: boolean | null;
  pages: FilePreflightPage[] | null;
  metadata: Record<string, string | null> | null;
  observations: string[] | null;
  concerns: string[] | null;
  pdf_boxes?: {
    pages?: Array<{
      page: number;
      media_box?: Record<string, number> | null;
      crop_box?: Record<string, number> | null;
      trim_box?: Record<string, number> | null;
      bleed_box?: Record<string, number> | null;
      crop_box_explicit?: boolean;
      trim_box_explicit?: boolean;
      bleed_box_explicit?: boolean;
    }>;
  } | null;
  bleed_analysis?: {
    pages?: Array<{
      page: number;
      status: "verified" | "insufficient" | "cannot_verify";
      left_in: number | null;
      right_in: number | null;
      top_in: number | null;
      bottom_in: number | null;
      minimum_bleed_in: number | null;
    }>;
    all_pages_verifiable?: boolean;
    all_pages_have_positive_bleed?: boolean;
  } | null;
  not_verified: string[] | null;
  recommended_next_step: string | null;
  preflighted_at: string | null;
  error_message: string | null;
};

type ProjectFile = {
  id: string;
  file_name: string;
  storage_path: string;
  file_type: string | null;
  file_size: number | null;
  category: FileCategory;
  uploaded_by: string;
  created_at: string;
  url: string | null;
  analysis?: FileAnalysis | null;
  preflight?: FilePreflight | null;
};

const fileCategories: {
  value: FileCategory;
  label: string;
}[] = [
  {
    value: "artwork",
    label: "ARTWORK",
  },
  {
    value: "reference",
    label: "REFERENCE",
  },
  {
    value: "production",
    label: "PRODUCTION",
  },
  {
    value: "sample",
    label: "SAMPLE",
  },
  {
    value: "other",
    label: "OTHER",
  },
];

export default function ProjectPage() {
  const params = useParams<{ projectId: string }>();
  const projectId = params.projectId;

  const [project, setProject] =
    useState<Project | null>(null);

  const [loading, setLoading] = useState(true);

  const [teamInfo, setTeamInfo] =
    useState<TeamInfo | null>(null);

  const [messagesLoading, setMessagesLoading] =
    useState(true);

  const [messages, setMessages] = useState<Message[]>(
    []
  );

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);

  const [files, setFiles] = useState<ProjectFile[]>([]);
  const [filesLoading, setFilesLoading] =
    useState(true);

  const [uploading, setUploading] =
    useState(false);

  const [uploadError, setUploadError] = useState<
    string | null
  >(null);

  const [analyzingFileId, setAnalyzingFileId] =
    useState<string | null>(null);

  const [fileAnalyses, setFileAnalyses] = useState<
    Record<string, FileAnalysis>
  >({});

  const [analysisErrors, setAnalysisErrors] = useState<
    Record<string, string>
  >({});

  const [preflightingFileId, setPreflightingFileId] =
    useState<string | null>(null);

  const [filePreflights, setFilePreflights] = useState<
    Record<string, FilePreflight>
  >({});

  const [preflightErrors, setPreflightErrors] = useState<
    Record<string, string>
  >({});

  const [selectedCategory, setSelectedCategory] =
    useState<FileCategory>("artwork");

  const messagesEndRef =
    useRef<HTMLDivElement | null>(null);

  const fileInputRef =
    useRef<HTMLInputElement | null>(null);

  /* which part of the workspace is showing: on a phone the tabs switch
     between them, on a wide screen the chat is always beside the project */
  /* A link such as /project/DCL-00061?tab=chat opens straight on that part
     (the dashboard's "Chat with DICI" button uses it). */
  const search = useSearchParams();
  const [tab, setTab] = useState<
    "overview" | "files" | "activity" | "chat"
  >(() => {
    const wanted = search.get("tab");
    return wanted === "chat" || wanted === "files" ? wanted : "overview";
  });

  const [activity, setActivity] = useState<ActivityRow[]>([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityFailed, setActivityFailed] = useState(false);

  /* the estimate the team has chosen to show; stays null while the site switch
     ESTIMATES_IN_APP is off */
  const [estimate, setEstimate] = useState<CustomerQuoteVersion | null>(null);

  /* one history request at a time; wantsActivityErrorRef is true when the
     Activity tab is waiting on it, so a failure is shown there */
  const activityInFlightRef = useRef(false);
  const wantsActivityErrorRef = useRef(false);

  const [hasEarlier, setHasEarlier] = useState(false);

  const [loadingEarlier, setLoadingEarlier] =
    useState(false);

  /* set while older messages are added at the top, so the view
     does not jump to the bottom */
  const keepScrollRef = useRef(false);

  /*
  |--------------------------------------------------------------------------
  | LOAD PROJECT
  |--------------------------------------------------------------------------
  */

  async function loadProject() {
    try {
      const response = await fetch(
        `/api/projects/${projectId}`,
        {
          cache: "no-store",
        }
      );

      const data = await response.json();

      if (!response.ok) {
        console.error("PROJECT LOAD ERROR:", data);
        return;
      }

      setProject(data.project);
    } catch (error) {
      console.error("PROJECT LOAD ERROR:", error);
    } finally {
      setLoading(false);
    }
  }

  /*
  |--------------------------------------------------------------------------
  | LOAD BABA HISTORY
  |--------------------------------------------------------------------------
  */

  async function loadMessages() {
    try {
      setMessagesLoading(true);

      const response = await fetch(
        `/api/projects/${projectId}/messages`,
        {
          cache: "no-store",
        }
      );

      const data = await response.json();

      if (!response.ok) {
        console.error("MESSAGE LOAD ERROR:", data);
        return;
      }

      const storedMessages: StoredMessage[] =
        Array.isArray(data.messages)
          ? data.messages
          : [];

      setMessages(
        storedMessages.map((item) => ({
          id: item.id,
          role: item.role,
          text: item.message,
          created_at: item.created_at,
        }))
      );

      setHasEarlier(data.hasMore === true);
    } catch (error) {
      console.error("MESSAGE LOAD ERROR:", error);
    } finally {
      setMessagesLoading(false);
    }
  }

  /* Stage history for the Activity tab and for the tracker dates. Read-only:
     rows are written by database triggers, never from this page. The page loads
     it straight away (quiet, so a failure changes nothing on screen); opening
     the Activity tab loads it again, so it is never out of date. */
  async function loadActivity(quiet = false) {
    /* one request at a time: if one is already running, the Activity tab just
       waits for it and shows its failure, if there is one */
    if (activityInFlightRef.current) {
      if (!quiet) {
        wantsActivityErrorRef.current = true;
      }
      return;
    }

    activityInFlightRef.current = true;
    wantsActivityErrorRef.current = !quiet;

    try {
      setActivityLoading(true);
      setActivityFailed(false);

      const response = await fetch(
        `/api/projects/${projectId}/activity`,
        { cache: "no-store" }
      );
      const data = await response.json().catch(() => null);

      if (!response.ok || !data) {
        if (wantsActivityErrorRef.current) {
          setActivityFailed(true);
        }
        return;
      }

      setActivity(cleanActivity(data.activity));
    } catch (error) {
      console.error("ACTIVITY LOAD ERROR:", error);
      if (wantsActivityErrorRef.current) {
        setActivityFailed(true);
      }
    } finally {
      activityInFlightRef.current = false;
      setActivityLoading(false);
    }
  }

  /* The newest estimate the team has shown to this customer (customer-safe
     fields only). A failure changes nothing on screen. */
  async function loadEstimate() {
    try {
      const response = await fetch(`/api/projects/${projectId}/estimate`, { cache: "no-store" });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data) return;
      setEstimate(data.estimate ?? null);
    } catch (error) {
      console.error("ESTIMATE LOAD ERROR:", error);
    }
  }

  async function loadEarlierMessages() {
    const oldest = messages.find(
      (item) => item.created_at
    )?.created_at;

    if (!oldest || loadingEarlier) {
      return;
    }

    try {
      setLoadingEarlier(true);

      const response = await fetch(
        `/api/projects/${projectId}/messages?before=${encodeURIComponent(
          oldest
        )}`,
        {
          cache: "no-store",
        }
      );

      const data = await response.json();

      if (!response.ok) {
        console.error("EARLIER MESSAGES ERROR:", data);
        return;
      }

      const older: StoredMessage[] = Array.isArray(
        data.messages
      )
        ? data.messages
        : [];

      keepScrollRef.current = true;

      setMessages((current) => [
        ...older.map((item) => ({
          id: item.id,
          role: item.role,
          text: item.message,
          created_at: item.created_at,
        })),
        ...current,
      ]);

      setHasEarlier(data.hasMore === true);
    } catch (error) {
      console.error("EARLIER MESSAGES ERROR:", error);
    } finally {
      setLoadingEarlier(false);
    }
  }

  /*
  |--------------------------------------------------------------------------
  | LOAD PROJECT FILES
  |--------------------------------------------------------------------------
  */

  async function loadFiles() {
    try {
      setFilesLoading(true);

      const response = await fetch(
        `/api/projects/${projectId}/files`,
        {
          cache: "no-store",
        }
      );

      const data = await response.json();

      if (!response.ok) {
        console.error("PROJECT FILE LOAD ERROR:", data);
        return;
      }

      const loadedFiles: ProjectFile[] =
        Array.isArray(data.files)
          ? data.files
          : [];

      setFiles(loadedFiles);

      const loadedAnalyses: Record<
        string,
        FileAnalysis
      > = {};

      for (const file of loadedFiles) {
        if (
          file.analysis &&
          file.analysis.status === "completed"
        ) {
          loadedAnalyses[file.id] =
            file.analysis;
        }
      }

      setFileAnalyses(
        loadedAnalyses
      );

      const loadedPreflights: Record<
        string,
        FilePreflight
      > = {};

      for (const file of loadedFiles) {
        if (file.preflight) {
          loadedPreflights[file.id] =
            file.preflight;
        }
      }

      setFilePreflights(
        loadedPreflights
      );
    } catch (error) {
      console.error(
        "PROJECT FILE LOAD ERROR:",
        error
      );
    } finally {
      setFilesLoading(false);
    }
  }

  /*
  |--------------------------------------------------------------------------
  | INITIAL LOAD
  |--------------------------------------------------------------------------
  */

  useEffect(() => {
    if (!projectId) {
      return;
    }

    loadProject();
    loadMessages();
    loadFiles();
    /* the tracker shows when each step was reached, so the history comes
       with the page; a failure here changes nothing on screen */
    loadActivity(true);
    if (ESTIMATES_IN_APP) void loadEstimate();
  }, [projectId]);

  /*
  |--------------------------------------------------------------------------
  | CHAT SCROLL
  |--------------------------------------------------------------------------
  */

  useEffect(() => {
    if (messagesLoading) {
      return;
    }

    if (keepScrollRef.current) {
      keepScrollRef.current = false;
      return;
    }

    messagesEndRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    });
  }, [messages, sending, messagesLoading]);

  /*
  |--------------------------------------------------------------------------
  | UPLOAD PROJECT FILE
  |--------------------------------------------------------------------------
  */

  async function handleFileUpload(
    event: ChangeEvent<HTMLInputElement>
  ) {
    const selectedFile =
      event.target.files?.[0];

    if (!selectedFile || uploading) {
      return;
    }

    try {
      setUploading(true);
      setUploadError(null);

      const formData = new FormData();

      formData.append("file", selectedFile);

      formData.append(
        "category",
        selectedCategory
      );

      const response = await fetch(
        `/api/projects/${projectId}/files`,
        {
          method: "POST",
          body: formData,
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            data?.details ||
            "File could not be uploaded."
        );
      }

      /*
       * Put the new file at the top immediately.
       */

      if (data.file) {
        const uploadedFile =
          data.file as ProjectFile;

        setFiles((current) => [
          uploadedFile,
          ...current,
        ]);

        const supportsFileIntelligence =
          uploadedFile.file_type === "image/jpeg" ||
          uploadedFile.file_type === "image/png" ||
          uploadedFile.file_type === "image/webp";

        if (supportsFileIntelligence) {
          void analyzeFile(uploadedFile);
        }

        const supportsProductionPreflight =
          uploadedFile.file_type === "application/pdf" ||
          uploadedFile.file_name.toLowerCase().endsWith(".pdf");

        if (supportsProductionPreflight) {
          void preflightFile(uploadedFile);
        }
      } else {
        await loadFiles();
      }

      /*
       * Clear the browser file input so the same
       * file can be selected again if necessary.
       */

      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    } catch (error) {
      console.error(
        "PROJECT FILE UPLOAD ERROR:",
        error
      );

      setUploadError(
        error instanceof Error
          ? error.message
          : "File could not be uploaded."
      );
    } finally {
      setUploading(false);
    }
  }

  /*
  |--------------------------------------------------------------------------
  | ANALYZE PROJECT FILE
  |--------------------------------------------------------------------------
  */

  async function analyzeFile(file: ProjectFile) {
    if (analyzingFileId) {
      return;
    }

    try {
      setAnalyzingFileId(file.id);

      setAnalysisErrors((current) => {
        const next = { ...current };
        delete next[file.id];
        return next;
      });

      const response = await fetch(
        `/api/projects/${projectId}/files/${file.id}/analyze`,
        {
          method: "POST",
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "File Intelligence could not analyze this file."
        );
      }

      if (data.analysis) {
        setFileAnalyses((current) => ({
          ...current,
          [file.id]: data.analysis,
        }));
      }
    } catch (error) {
      console.error("FILE INTELLIGENCE ERROR:", error);

      setAnalysisErrors((current) => ({
        ...current,
        [file.id]:
          error instanceof Error
            ? error.message
            : "File Intelligence could not analyze this file.",
      }));
    } finally {
      setAnalyzingFileId(null);
    }
  }

  /*
  |--------------------------------------------------------------------------
  | PREFLIGHT PDF
  |--------------------------------------------------------------------------
  */

  async function preflightFile(file: ProjectFile) {
    if (preflightingFileId) {
      return;
    }

    try {
      setPreflightingFileId(file.id);

      setPreflightErrors((current) => {
        const next = { ...current };
        delete next[file.id];
        return next;
      });

      const response = await fetch(
        `/api/projects/${projectId}/files/${file.id}/preflight`,
        {
          method: "POST",
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "Production Preflight could not inspect this PDF."
        );
      }

      const saved =
        data.saved_preflight || data.preflight;

      if (saved) {
        setFilePreflights((current) => ({
          ...current,
          [file.id]: saved,
        }));
      }
    } catch (error) {
      console.error("PRODUCTION PREFLIGHT ERROR:", error);

      setPreflightErrors((current) => ({
        ...current,
        [file.id]:
          error instanceof Error
            ? error.message
            : "Production Preflight could not inspect this PDF.",
      }));
    } finally {
      setPreflightingFileId(null);
    }
  }

  /*
  |--------------------------------------------------------------------------
  | SEND MESSAGE TO BABA
  |--------------------------------------------------------------------------
  */

  async function sendMessage() {
    const cleanMessage = input.trim();

    if (!cleanMessage || sending) {
      return;
    }

    setInput("");
    setSending(true);

    setMessages((current) => [
      ...current,
      {
        role: "user",
        text: cleanMessage,
      },
    ]);

    /* null = the request never got an answer (network down) */
    let failedStatus: number | null = null;
    let failedMessage: unknown = null;

    try {
      const response = await fetch(
        `/api/projects/${projectId}/baba`,
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json",
          },

          body: JSON.stringify({
            message: cleanMessage,
          }),
        }
      );

      failedStatus = response.status;

      const data = await response.json().catch(() => null);

      if (!response.ok || !data) {
        failedMessage = data?.error;
        throw new Error("BABA request failed");
      }

      if (data.project) {
        setProject(data.project);
      } else {
        await loadProject();
      }

      setMessages((current) => [
        ...current,
        {
          role: "baba",
          text:
            data.reply ||
            "Got it. I saved the new details to this project.",
        },
      ]);
    } catch (error) {
      console.error("BABA ERROR:", error);

      /* give the customer their words back so nothing is lost */
      setInput((current) => current || cleanMessage);

      setMessages((current) => [
        ...current,
        {
          role: "baba",
          text: chatErrorMessage(
            failedStatus,
            failedMessage
          ),
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  /* Team-only extras: who owns the project and which factory has it. The
     reads go through the signed-in user's client, so RLS only answers for
     the DCL team; everyone else simply gets nothing. */
  useEffect(() => {
    if (!project?.id) return;
    let cancelled = false;

    (async () => {
      const supabase = getBrowserSupabase();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      const { data: me } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .maybeSingle();
      if (!me || !["dcl_staff", "dcl_admin"].includes(me.role)) return;

      const { data: row } = await supabase
        .from("projects")
        .select("owner_id, factory_id")
        .eq("id", project.id)
        .maybeSingle();

      const [owner, factory] = await Promise.all([
        row?.owner_id
          ? supabase.from("profiles").select("full_name, email").eq("id", row.owner_id).maybeSingle()
          : Promise.resolve({ data: null }),
        row?.factory_id
          ? supabase.from("factories").select("name").eq("id", row.factory_id).maybeSingle()
          : Promise.resolve({ data: null }),
      ]);

      if (cancelled) return;
      setTeamInfo({
        owner: owner.data ? owner.data.full_name || owner.data.email || "Customer" : "Not linked",
        factory: factory.data?.name ?? "No factory",
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [project?.id]);

  function handleKeyDown(
    event: React.KeyboardEvent<HTMLInputElement>
  ) {
    if (
      event.key === "Enter" &&
      !event.shiftKey
    ) {
      event.preventDefault();
      sendMessage();
    }
  }

  /*
  |--------------------------------------------------------------------------
  | LOADING
  |--------------------------------------------------------------------------
  */

  if (loading) {
    return (
      <main className={`loading-screen ${brandFont.className}`}>
        <span className="status-dot" />
        Loading project…
        <style jsx>{styles}</style>
      </main>
    );
  }

  if (!project) {
    return (
      <main className={`loading-screen ${brandFont.className}`}>
        Project not found, or you don’t have access to it.
        <style jsx>{styles}</style>
      </main>
    );
  }

  /*
  |--------------------------------------------------------------------------
  | DISPLAY VALUES
  |--------------------------------------------------------------------------
  */

  /* The team sees the exact blueprint stage names; a customer sees plain words. */
  const stageLabel = (value: string) =>
    teamInfo
      ? projectStatusLabel(value)
      : customerStatusLabel(value);

  const status = stageLabel(
    project.status || "development"
  );

  const currentStage = stageIndex(project.status);

  /* The five steps with the date each one was reached, and which one is
     "now". Without history the dates are simply missing. */
  const tracker = trackerSteps(project.status, activity);

  /* the newest chat message, for the preview under the status; messages that
     are only on screen and not saved yet have no date and are skipped */
  const estimateText = estimate ? describeCustomerVersion(estimate) : null;

  const latestPreview = toPreview(
    latestMessage(
      messages
        .filter((item) => item.created_at)
        .map((item) => ({
          role: item.role,
          message: item.text,
          created_at: item.created_at as string,
        }))
    )
  );

  const quantity =
    project.quantity != null
      ? `${project.quantity.toLocaleString()} PCS`
      : "NOT SET";

  const units =
    project.units != null
      ? project.units.toLocaleString()
      : "NOT SET";

  const flavors =
    project.flavor_count &&
    project.flavor_split
      ? `${project.flavor_count} × ${project.flavor_split.toLocaleString()} PCS`
      : project.flavor_count
      ? `${project.flavor_count}`
      : "NOT SET";

  const artwork =
    project.artwork_status ||
    "NO ARTWORK YET";

  const briefFields = [
    project.pouch_size,
    project.box_dimensions,
    project.material,
    project.finish,
    project.closure,
  ];

  const completedFields =
    briefFields.filter(
      (value) =>
        value &&
        String(value).trim().length > 0
    ).length;

  const briefComplete =
    completedFields === 5;

  /* a picture for the header: the newest uploaded image, else the DCL box */
  const heroImage =
    files.find(
      (file) =>
        file.url &&
        file.file_type?.startsWith("image/")
    )?.url || "/dcl-box.png";

  const updatedLabel = project.updated_at
    ? new Date(
        project.updated_at
      ).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : null;

  return (
    <>
      <main className={`page ${brandFont.className}`}>
        <Header />

        {/* PROJECT BAR */}

        <header className="topbar">
          <button
            className="icon-button"
            onClick={() =>
              window.history.back()
            }
            aria-label="Go back"
          >
            ←
          </button>

          <div className="project-header">
            <div className="project-number">
              {project.project_number}
            </div>
          </div>

          {teamInfo ? (
            <Link
              href={`/admin/projects/${project.id}`}
              className="team-link"
            >
              Edit in team workspace
            </Link>
          ) : (
            <span className="topbar-spacer" />
          )}
        </header>

        <div className="content">
          <div
            className="workspace"
            data-tab={tab}
          >
          <div className="left-col">
          {/* HERO */}

          <section className="hero">
            <div className="hero-text">
              <h1>
                {project.title ||
                  "Untitled project"}
              </h1>

              <div className="hero-status">
                <span className="status-dot" />
                {status}
              </div>

              <ul className="hero-meta-row">
                <li>
                  <span>ID</span>
                  {project.project_number}
                </li>
                {updatedLabel && (
                  <li>
                    <span>Updated</span>
                    {updatedLabel}
                  </li>
                )}
                <li>
                  <span>Units</span>
                  {project.units ?? "—"}
                </li>
              </ul>

              {teamInfo && (
                <p className="team-meta">
                  <strong>Customer:</strong> {teamInfo.owner}
                  <span>·</span>
                  <strong>Factory:</strong> {teamInfo.factory}
                </p>
              )}
            </div>

            <div className="hero-image">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={heroImage}
                alt=""
              />
            </div>
          </section>

          {/* TABS */}

          <nav
            className="tabs"
            aria-label="Project sections"
          >
            {(
              [
                ["overview", "Overview"],
                ["files", "Files"],
                ["activity", "Activity"],
                ["chat", "Chat"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={
                  tab === value
                    ? `tab tab-${value} tab-active`
                    : `tab tab-${value}`
                }
                aria-current={
                  tab === value
                    ? "page"
                    : undefined
                }
                onClick={() => {
                  setTab(value);
                  if (value === "activity") void loadActivity();
                }}
              >
                {label}
                {value === "files" &&
                  files.length > 0 && (
                    <span className="tab-count">
                      {files.length}
                    </span>
                  )}
              </button>
            ))}
          </nav>

          <div className="main-col">

          {/* PROJECT STATUS */}

          <section className="section status-section">
            <div className="eyebrow">
              Project status
            </div>

            <ol className="timeline">
              {tracker.map((step, index) => (
                <li key={step.label} className="timeline-item">
                  {index > 0 && <TimelineLine done={index <= currentStage} />}
                  <TimelineStep
                    label={step.label}
                    active={index === currentStage}
                    done={index < currentStage}
                    state={step.state}
                    date={step.date}
                  />
                </li>
              ))}
            </ol>

            <div className="current-card">
              <div className="small-label">
                Currently
              </div>

              <strong>
                {status}
                {currentStage === 0 &&
                  (briefComplete
                    ? " · brief complete"
                    : " · brief in progress")}
              </strong>
            </div>
          </section>

          {/* LATEST MESSAGE */}

          <section className="section latest-section">
            <div className="eyebrow">
              LATEST MESSAGE
            </div>

            {latestPreview ? (
              <button
                className="latest-message"
                onClick={() => setTab("chat")}
              >
                <span className="latest-text">
                  <strong>{latestPreview.from}: </strong>
                  {latestPreview.text}
                </span>

                <span className="latest-meta">
                  {activityDate(latestPreview.createdAt)} · OPEN CHAT ↗
                </span>
              </button>
            ) : (
              <button
                className="latest-message"
                onClick={() => setTab("chat")}
              >
                <span className="latest-text">
                  No messages yet. Say hello to DICI.
                </span>

                <span className="latest-meta">
                  OPEN CHAT ↗
                </span>
              </button>
            )}
          </section>

          {/* YOUR ESTIMATE (only once the site switch is on) */}

          {ESTIMATES_IN_APP && (
            <section className="section estimate-section">
              <div className="eyebrow">
                {(estimateText?.heading ?? "Your estimate").toUpperCase()}
              </div>

              {estimateText ? (
                <div className="estimate-card">
                  <div className="estimate-total">
                    {estimateText.total}
                  </div>

                  <div className="estimate-sub">
                    {estimateText.perPiece} · {estimateText.quantity}
                  </div>

                  {estimateText.lead && (
                    <div className="estimate-line">
                      {estimateText.lead}
                    </div>
                  )}

                  {estimateText.included && (
                    <div className="estimate-line">
                      {estimateText.included}
                    </div>
                  )}

                  {estimateText.notIncluded && (
                    <div className="estimate-line">
                      {estimateText.notIncluded}
                    </div>
                  )}

                  <div className="estimate-notice">
                    {estimateText.notice} · {estimateText.version}
                  </div>

                  <a
                    className="estimate-download"
                    href={`/api/projects/${encodeURIComponent(projectId)}/estimate/pdf?version=${estimate?.version ?? 1}`}
                  >
                    DOWNLOAD PDF
                  </a>
                </div>
              ) : (
                <p className="estimate-empty">
                  Our team will send your estimate here.
                </p>
              )}
            </section>
          )}

          {/* PAYMENT (shows only once the server has payments switched on) */}

          <PaymentCard projectId={projectId} />

          {/* PROOF (shows only once the factory has sent one) */}

          <ProofCard projectId={projectId} />

          {/* PRODUCTION UPDATES (shows only once the factory has posted one) */}

          <ProductionCard projectId={projectId} />

          {/* SHIPPING (shows only once the factory has saved the tracking number) */}

          <ShippingCard projectId={projectId} />

          {/* PROJECT BRIEF */}

          <section className="section brief-section">
            <div className="section-heading">
              <div className="eyebrow">
                PROJECT BRIEF
              </div>

              <div className="completion">
                {completedFields}/5 COMPLETE
              </div>
            </div>

            <div className="brief-grid">
              <BriefItem
                label="QUANTITY"
                value={quantity}
              />

              <BriefItem
                label="UNITS"
                value={units}
              />

              <BriefItem
                label="DESIGNS"
                value={flavors}
              />

              <BriefItem
                label="USE"
                value={
                  project.use_type ||
                  "NOT SET"
                }
              />

              <BriefItem
                label="POUCH SIZE"
                value={
                  project.pouch_size ||
                  "NOT SET"
                }
              />

              <BriefItem
                label="BOX DIMENSIONS"
                value={
                  project.box_dimensions ||
                  "NOT SET"
                }
              />

              <BriefItem
                label="MATERIAL"
                value={
                  project.material ||
                  "NOT SET"
                }
              />

              <BriefItem
                label="FINISH"
                value={
                  project.finish ||
                  "NOT SET"
                }
              />

              <BriefItem
                label="CLOSURE"
                value={
                  project.closure ||
                  "NOT SET"
                }
              />

              <BriefItem
                label="ARTWORK"
                value={artwork}
              />
            </div>
          </section>

          {/* PROJECT FILES */}

          <section className="section files-section">
            <div className="files-heading">
              <div>
                <div className="eyebrow">
                  PROJECT FILES
                </div>

                <div className="files-count">
                  {files.length}{" "}
                  {files.length === 1
                    ? "FILE"
                    : "FILES"}
                </div>
              </div>

              <button
                className="upload-button"
                onClick={() =>
                  fileInputRef.current?.click()
                }
                disabled={uploading}
              >
                {uploading
                  ? "UPLOADING..."
                  : "+ UPLOAD FILE"}
              </button>
            </div>

            <input
              ref={fileInputRef}
              className="hidden-file-input"
              type="file"
              onChange={handleFileUpload}
            />

            <div className="category-row">
              {fileCategories.map(
                (category) => (
                  <button
                    key={category.value}
                    className={
                      selectedCategory ===
                      category.value
                        ? "category-button category-button-active"
                        : "category-button"
                    }
                    onClick={() =>
                      setSelectedCategory(
                        category.value
                      )
                    }
                    disabled={uploading}
                  >
                    {category.label}
                  </button>
                )
              )}
            </div>

            <div className="category-help">
              New uploads will be saved as{" "}
              <strong>
                {selectedCategory.toUpperCase()}
              </strong>
              .
            </div>

            {uploadError && (
              <div className="upload-error">
                {uploadError}
              </div>
            )}

            {filesLoading && (
              <div className="files-loading">
                LOADING PROJECT FILES...
              </div>
            )}

            {!filesLoading &&
              files.length === 0 && (
                <div className="empty-files">
                  <div className="empty-file-icon">
                    +
                  </div>

                  <div>
                    <strong>
                      NO PROJECT FILES YET
                    </strong>

                    <p>
                      Upload artwork,
                      references, production
                      files, or sample
                      documentation.
                    </p>
                  </div>
                </div>
              )}

            {!filesLoading &&
              files.length > 0 && (
                <div className="file-list">
                  {files.map((file) => (
                    <ProjectFileCard
                      key={file.id}
                      file={file}
                      analysis={fileAnalyses[file.id] || null}
                      analyzing={analyzingFileId === file.id}
                      analysisError={analysisErrors[file.id] || null}
                      analysisLocked={
                        analyzingFileId !== null &&
                        analyzingFileId !== file.id
                      }
                      onAnalyze={() => analyzeFile(file)}
                      preflight={filePreflights[file.id] || null}
                      preflighting={preflightingFileId === file.id}
                      preflightError={preflightErrors[file.id] || null}
                      preflightLocked={
                        preflightingFileId !== null &&
                        preflightingFileId !== file.id
                      }
                      onPreflight={() => preflightFile(file)}
                    />
                  ))}
                </div>
              )}
          </section>

          {/* ACTIVITY */}

          <section className="section activity-section">
            <div className="eyebrow">
              ACTIVITY
            </div>

            {activityLoading && (
              <div className="files-loading">
                LOADING HISTORY...
              </div>
            )}

            {!activityLoading && activityFailed && (
              <div className="upload-error">
                The history could not be loaded. Please try again in a moment.
              </div>
            )}

            {!activityLoading &&
              !activityFailed &&
              activity.length === 0 && (
                <p className="activity-empty">
                  Nothing has happened on this project yet.
                </p>
              )}

            {!activityLoading &&
              !activityFailed &&
              activity.length > 0 && (
                <ol className="activity-list">
                  {activity.map((item) => (
                    <li
                      key={item.id}
                      className="activity-item"
                    >
                      <span className="activity-dot" />

                      <div>
                        <div className="activity-text">
                          {describeActivity(
                            item,
                            stageLabel
                          )}
                        </div>

                        <div className="activity-date">
                          {activityDate(item.created_at)}
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
          </section>

          </div>
          </div>

          {/* BABA */}

          <aside className="chat-col">
          <section
            className={
              briefComplete
                ? "baba-section baba-section-complete"
                : "baba-section"
            }
          >
            <div className="baba-heading">
              <div>
                <div className="eyebrow">
                  DICI
                </div>

                <div className="baba-online">
                  <span className="status-dot" />
                  ONLINE
                </div>
              </div>

              <BabaAvatar large />
            </div>

            {briefComplete && (
              <div className="baba-mode">
                PROJECT ASSISTANT
                <span>BRIEF READY</span>
              </div>
            )}

            <div className="conversation">
              {messagesLoading && (
                <div className="history-loading">
                  LOADING CONVERSATION...
                </div>
              )}

              {!messagesLoading && hasEarlier && (
                <button
                  type="button"
                  className="analyze-button"
                  onClick={loadEarlierMessages}
                  disabled={loadingEarlier}
                >
                  {loadingEarlier
                    ? "LOADING..."
                    : "SHOW EARLIER MESSAGES"}
                </button>
              )}

              {!messagesLoading &&
                messages.length === 0 && (
                  <div className="message-row baba-row">
                    <BabaAvatar />

                    <div className="message baba-message">
                      Your production brief
                      is ready. Message me
                      whenever you want to
                      update or discuss this
                      project.
                    </div>
                  </div>
                )}

              {!messagesLoading &&
                messages.map(
                  (message, index) => {
                    if (
                      message.role === "user"
                    ) {
                      return (
                        <div
                          className="message-row user-row"
                          key={
                            message.id ||
                            `user-${index}`
                          }
                        >
                          <div className="message user-message">
                            {message.text}
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        className="message-row baba-row"
                        key={
                          message.id ||
                          `baba-${index}`
                        }
                      >
                        <BabaAvatar />

                        <div className="message baba-message">
                          {message.text}
                        </div>
                      </div>
                    );
                  }
                )}

              {sending && (
                <div className="message-row baba-row">
                  <BabaAvatar />

                  <div className="thinking">
                    <span />
                    <span />
                    <span />
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          </section>

      {/* MESSAGE BABA */}

      <div className="composer-shell">
        <div className="composer-inner">
          <div className="composer">
            <input
              value={input}
              onChange={(event) =>
                setInput(
                  event.target.value
                )
              }
              onKeyDown={handleKeyDown}
              placeholder={
                sending
                  ? "DICI is thinking..."
                  : "Message DICI"
              }
              disabled={sending}
            />

            <button
              className="send-button"
              onClick={sendMessage}
              disabled={
                sending || !input.trim()
              }
              aria-label="Send message"
            >
              ↑
            </button>
          </div>
        </div>
      </div>
          </aside>
          </div>
        </div>

        <div className="site-footer">
          <Footer />
        </div>
      </main>

      {tab !== "chat" && (
        <button
          type="button"
          className="ask-fab"
          onClick={() => {
            setTab("chat");
            window.scrollTo({ top: 0 });
          }}
        >
          Ask DICI
        </button>
      )}

      <style jsx>{styles}</style>
    </>
  );
}

/*
|--------------------------------------------------------------------------
| PROJECT FILE CARD
|--------------------------------------------------------------------------
*/

function ProjectFileCard({
  file,
  analysis,
  analyzing,
  analysisError,
  analysisLocked,
  onAnalyze,
  preflight,
  preflighting,
  preflightError,
  preflightLocked,
  onPreflight,
}: {
  file: ProjectFile;
  analysis: FileAnalysis | null;
  analyzing: boolean;
  analysisError: string | null;
  analysisLocked: boolean;
  onAnalyze: () => void;
  preflight: FilePreflight | null;
  preflighting: boolean;
  preflightError: string | null;
  preflightLocked: boolean;
  onPreflight: () => void;
}) {
  const extension = fileExtension(
    file.file_name
  );

  const size = formatFileSize(
    file.file_size
  );

  const uploaded = activityDate(
    file.created_at
  );

  const download = downloadHref(
    file.url,
    file.file_name
  );

  /* an image that cannot be drawn (expired link, broken file) falls back to
     the extension tile instead of a broken picture */
  const [thumbFailed, setThumbFailed] =
    useState(false);

  const showThumbnail =
    Boolean(file.url) &&
    !thumbFailed &&
    canShowThumbnail(
      file.file_type,
      file.file_name
    );

  const canAnalyze =
    file.file_type === "image/jpeg" ||
    file.file_type === "image/png" ||
    file.file_type === "image/webp";

  const canPreflight =
    file.file_type === "application/pdf" ||
    file.file_name.toLowerCase().endsWith(".pdf");

  const firstBoxPage =
    preflight?.pdf_boxes?.pages?.[0] || null;

  const firstBleedPage =
    preflight?.bleed_analysis?.pages?.[0] || null;

  const hasMeasuredWarning =
    firstBleedPage?.status === "insufficient" ||
    preflight?.consistent_page_size === false;

  const hasUnverifiedProductionData =
    Boolean(
      preflight &&
        (
          !firstBoxPage?.trim_box_explicit ||
          !firstBoxPage?.bleed_box_explicit ||
          firstBleedPage?.status === "cannot_verify" ||
          (preflight.not_verified?.length || 0) > 0
        )
    );

  const preflightDisplayStatus =
    !preflight
      ? "NOT PREFLIGHTED"
      : hasMeasuredWarning
      ? "WARNING"
      : hasUnverifiedProductionData
      ? "PREFLIGHT INCOMPLETE"
      : "VERIFIED";

  const preflightStatusClass =
    !preflight
      ? "intelligence-status"
      : hasMeasuredWarning
      ? "intelligence-status preflight-status-warning"
      : hasUnverifiedProductionData
      ? "intelligence-status preflight-status-unverified"
      : "intelligence-status intelligence-status-complete";

  function openFile() {
    if (!file.url) {
      return;
    }

    window.open(
      file.url,
      "_blank",
      "noopener,noreferrer"
    );
  }

  return (
    <div className="file-card-shell">
      <div
        className={
          file.url
            ? "file-card"
            : "file-card file-card-disabled"
        }
      >
        <button
          className="file-main"
          onClick={openFile}
          disabled={!file.url}
          aria-label={`Open ${file.file_name}`}
        >
          <div className="file-icon">
            {showThumbnail ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={file.url as string}
                alt=""
                loading="lazy"
                onError={() =>
                  setThumbFailed(true)
                }
              />
            ) : (
              extension
            )}
          </div>

          <div className="file-info">
            <div className="file-name">
              {file.file_name}
            </div>

            <div className="file-meta">
              <span>
                {file.category.toUpperCase()}
              </span>

              {size && (
                <>
                  <i>·</i>
                  <span>{size}</span>
                </>
              )}

              {uploaded && (
                <>
                  <i>·</i>
                  <span>{uploaded}</span>
                </>
              )}
            </div>
          </div>
        </button>

        {download && (
          <a
            className="file-download"
            href={download}
            download={file.file_name}
            aria-label={`Download ${file.file_name}`}
          >
            SAVE
          </a>
        )}

        {file.url && (
          <button
            className="file-open"
            onClick={openFile}
            aria-label={`Open ${file.file_name} in a new tab`}
          >
            ↗
          </button>
        )}
      </div>

      {canAnalyze && (
        <div className="intelligence-panel">
          <div className="intelligence-topline">
            <div>
              <div className="small-label">
                FILE INTELLIGENCE
              </div>

              <div
                className={
                  analysis
                    ? "intelligence-status intelligence-status-complete"
                    : analyzing
                    ? "intelligence-status intelligence-status-processing"
                    : "intelligence-status"
                }
              >
                <span className="intelligence-dot" />

                {analyzing
                  ? "ANALYZING..."
                  : analysis
                  ? "ANALYSIS COMPLETE"
                  : "NOT ANALYZED"}
              </div>
            </div>

            <button
              className="analyze-button"
              onClick={onAnalyze}
              disabled={
                analyzing ||
                analysisLocked
              }
            >
              {analyzing
                ? "ANALYZING..."
                : analysis
                ? "RE-ANALYZE"
                : "ANALYZE ARTWORK"}
            </button>
          </div>

          {analysisError && (
            <div className="analysis-error">
              {analysisError}
            </div>
          )}

          {analysis && (
            <div className="analysis-results">
              <div className="analysis-facts">
                <span>
                  {analysis.format || extension}
                </span>

                {analysis.width_px &&
                  analysis.height_px && (
                    <span>
                      {analysis.width_px.toLocaleString()} ×{" "}
                      {analysis.height_px.toLocaleString()} PX
                    </span>
                  )}

                {analysis.artwork_type && (
                  <span>
                    {analysis.artwork_type.toUpperCase()}
                  </span>
                )}
              </div>

              {analysis.visual_summary && (
                <AnalysisItem
                  label="OBSERVATION"
                  value={analysis.visual_summary}
                />
              )}

              {analysis.possible_concerns && (
                <AnalysisItem
                  label="POSSIBLE CONCERNS"
                  value={analysis.possible_concerns}
                />
              )}

              {analysis.recommended_next_step && (
                <AnalysisItem
                  label="RECOMMENDED NEXT STEP"
                  value={analysis.recommended_next_step}
                />
              )}

              <div className="analysis-disclaimer">
                VISUAL FILE INTELLIGENCE · NOT A FULL
                TECHNICAL PREFLIGHT
              </div>
            </div>
          )}
        </div>
      )}

      {canPreflight && (
        <div className="intelligence-panel preflight-panel">
          <div className="intelligence-topline">
            <div>
              <div className="small-label">
                PRODUCTION PREFLIGHT
              </div>

              <div
                className={
                  preflighting
                    ? "intelligence-status intelligence-status-processing"
                    : preflightStatusClass
                }
              >
                <span className="intelligence-dot" />
                {preflighting
                  ? "PREFLIGHTING..."
                  : preflightDisplayStatus}
              </div>
            </div>

            <button
              className="analyze-button"
              onClick={onPreflight}
              disabled={
                preflighting ||
                preflightLocked
              }
            >
              {preflighting
                ? "PREFLIGHTING..."
                : preflight
                ? "RE-RUN PREFLIGHT"
                : "RUN PREFLIGHT"}
            </button>
          </div>

          {preflightError && (
            <div className="analysis-error">
              {preflightError}
            </div>
          )}

          {preflight && (
            <div className="analysis-results">
              <div className="analysis-facts">
                <span>PDF</span>
                {preflight.page_count != null && (
                  <span>
                    {preflight.page_count}{" "}
                    {preflight.page_count === 1
                      ? "PAGE"
                      : "PAGES"}
                  </span>
                )}
                {preflight.pages?.[0] && (
                  <span>
                    {preflight.pages[0].width_in} ×{" "}
                    {preflight.pages[0].height_in} IN
                  </span>
                )}
              </div>

              {preflight.pages?.[0] && (
                <AnalysisItem
                  label="DOCUMENT"
                  value={`${preflight.pages[0].orientation.toUpperCase()} · ${
                    preflight.consistent_page_size
                      ? "CONSISTENT PAGE SIZE"
                      : "MIXED PAGE SIZES"
                  }`}
                />
              )}

              {preflight.version === "v2.2" && (
                <div className="production-checks">
                  <div className="small-label">
                    PRODUCTION CHECKS
                  </div>

                  <ProductionCheck
                    label="TRIM BOX"
                    state={
                      firstBoxPage?.trim_box_explicit
                        ? "verified"
                        : "unverified"
                    }
                    value={
                      firstBoxPage?.trim_box_explicit
                        ? "DEFINED"
                        : "NOT DEFINED"
                    }
                  />

                  <ProductionCheck
                    label="BLEED"
                    state={
                      firstBleedPage?.status === "verified"
                        ? "verified"
                        : firstBleedPage?.status === "insufficient"
                        ? "warning"
                        : "unverified"
                    }
                    value={
                      firstBleedPage?.status === "verified"
                        ? `${firstBleedPage.minimum_bleed_in} IN MINIMUM`
                        : firstBleedPage?.status === "insufficient"
                        ? "INSUFFICIENT"
                        : "CANNOT VERIFY"
                    }
                  />
                </div>
              )}

              {preflight.observations &&
                preflight.observations.length > 0 && (
                  <AnalysisItem
                    label="OBSERVATIONS"
                    value={preflight.observations.join(" ")}
                  />
                )}

              {preflight.concerns &&
                preflight.concerns.length > 0 && (
                  <AnalysisItem
                    label={
                      hasMeasuredWarning
                        ? "WARNING DETAILS"
                        : "WHY IT'S UNVERIFIED"
                    }
                    value={preflight.concerns.join(" ")}
                  />
                )}

              {preflight.not_verified &&
                preflight.not_verified.length > 0 && (
                  <AnalysisItem
                    label="NOT YET VERIFIED"
                    value={preflight.not_verified.join(" · ")}
                  />
                )}

              {preflight.recommended_next_step && (
                <AnalysisItem
                  label="RECOMMENDED NEXT STEP"
                  value={preflight.recommended_next_step}
                />
              )}

              <div className="analysis-disclaimer">
                PRODUCTION PREFLIGHT · NOT FINAL
                PRODUCTION APPROVAL
              </div>
            </div>
          )}
        </div>
      )}

      {!canAnalyze && !canPreflight && (
        <div className="intelligence-unsupported">
          FILE INTELLIGENCE V1 SUPPORTS JPG, PNG,
          AND WEBP · PRODUCTION PREFLIGHT V2.2
          SUPPORTS PDF
        </div>
      )}
    </div>
  );
}

function ProductionCheck({
  label,
  state,
  value,
}: {
  label: string;
  state: "verified" | "warning" | "unverified";
  value: string;
}) {
  const symbol =
    state === "verified"
      ? "✓"
      : state === "warning"
      ? "!"
      : "○";

  return (
    <div className={`production-check production-check-${state}`}>
      <div className="production-check-name">
        {label}
      </div>

      <div className="production-check-value">
        <span className="production-check-symbol">
          {symbol}
        </span>
        {value}
      </div>
    </div>
  );
}

function AnalysisItem({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="analysis-item">
      <div className="small-label">
        {label}
      </div>

      <p>{value}</p>
    </div>
  );
}

/*
|--------------------------------------------------------------------------
| HELPERS
|--------------------------------------------------------------------------
*/

function BriefItem({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="brief-item">
      <div className="small-label">
        {label}
      </div>

      <div className="brief-value">
        {value}
      </div>
    </div>
  );
}

/* One small line icon per journey step (lib/projectJourney.ts): Brief, Quote, Proof, Production, Delivery.
   Drawn here so there is no icon library to load. Decorative: the step's name and state are read out
   by the screen-reader text next to it. */
function StepIcon({ label }: { label: string }) {
  const paths: Record<string, React.ReactNode> = {
    Brief: (
      <>
        <rect x="5" y="4.5" width="14" height="17" rx="2" />
        <path d="M9 4.5V3h6v1.5" />
        <path d="M8.5 11h7M8.5 14.5h7M8.5 18h4" />
      </>
    ),
    Quote: (
      <>
        <path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" />
        <path d="M9.5 8h5M9.5 12h5" />
      </>
    ),
    Proof: (
      <>
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
    Production: (
      <>
        <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" />
        <path d="M4 7.5l8 4.5 8-4.5M12 12v9" />
      </>
    ),
    Delivery: (
      <>
        <path d="M2 6h11v10H2z" />
        <path d="M13 9h4l3.5 3.5V16H13z" />
        <circle cx="6.5" cy="17.5" r="1.8" />
        <circle cx="16.5" cy="17.5" r="1.8" />
      </>
    ),
  };
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="timeline-icon"
    >
      {paths[label] ?? <circle cx="12" cy="12" r="4" />}
    </svg>
  );
}

function TimelineStep({
  label,
  active,
  done = false,
  state,
  date,
}: {
  label: string;
  active: boolean;
  done?: boolean;
  state: "done" | "now" | "upcoming";
  date: string;
}) {
  /* what a screen reader hears: the step, and when it happened */
  const spoken =
    state === "now"
      ? "Current step"
      : state === "done" && date
      ? `Completed ${date}`
      : state === "done"
      ? "Completed"
      : "Not started yet";

  return (
    <div className="timeline-step" aria-current={active ? "step" : undefined}>
      <span
        aria-hidden="true"
        className={
          active
            ? "timeline-dot active"
            : done
            ? "timeline-dot done"
            : "timeline-dot"
        }
      >
        <StepIcon label={label} />
      </span>

      <strong
        className={
          active
            ? "timeline-label active-label"
            : "timeline-label"
        }
      >
        {label}
      </strong>

      {/* The visible date repeats what the screen reader hears, so it is
          hidden from it. The empty span keeps every step the same height. */}
      {state === "now" ? (
        <span className="timeline-date now" aria-hidden="true">
          Now
        </span>
      ) : (
        <span className="timeline-date" aria-hidden="true">
          {date}
        </span>
      )}

      <span className="sr-only">{spoken}</span>
    </div>
  );
}

function TimelineLine({ done = false }: { done?: boolean }) {
  return (
    <div className={done ? "timeline-line done" : "timeline-line"} />
  );
}

function BabaAvatar({
  large = false,
}: {
  large?: boolean;
}) {
  return (
    <div
      className={
        large
          ? "baba-avatar large"
          : "baba-avatar"
      }
    >
      <span />
      <span />
    </div>
  );
}

/*
|--------------------------------------------------------------------------
| STYLES
|--------------------------------------------------------------------------
*/

const styles = `
  :global(*) {
    box-sizing: border-box;
  }

  :global(html) {
    background: #ffffff;
  }

  :global(body) {
    margin: 0;
    background: #ffffff;
    color: #090909;
    font-family: Arial, Helvetica, sans-serif;
  }

  :global(button),
  :global(input) {
    font: inherit;
  }

  .page {
    width: 100%;
    min-height: 100vh;
    background: #ffffff;
    color: #0a0a0a;
    padding-bottom: 130px;
  }

  .site-footer {
    margin-top: 64px;
  }

  .team-link {
    border-radius: 999px;
    background: #0a0a0a;
    color: #ffffff;
    padding: 10px 18px;
    font-size: 13px;
    font-weight: 800;
    text-decoration: none;
    white-space: nowrap;
  }

  .topbar-spacer {
    width: 48px;
  }

  .hero-specs {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 28px;
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: 16px;
    font-weight: 700;
  }

  .hero-specs span {
    display: block;
    color: #52525b;
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  .team-meta {
    margin: 20px 0 0;
    padding: 12px 16px;
    border-radius: 14px;
    background: #f4f4f5;
    font-size: 14px;
  }

  .team-meta span {
    margin: 0 8px;
  }

  .loading-screen {
    min-height: 100vh;
    color: #0a0a0a;
    background: #ffffff;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    font-size: 13px;
    letter-spacing: 0.12em;
  }

  .topbar {
    position: relative;
    height: 96px;
    margin-top: 16px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 28px;
    border-bottom: 1px solid #e8e8e8;
    background: rgba(255, 255, 255, 0.96);
    z-index: 10;
  }

  .project-header {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    text-align: center;
    white-space: nowrap;
  }

  .project-number {
    font-size: 20px;
    font-weight: 900;
    letter-spacing: 0.02em;
  }

  .project-status {
    margin-top: 8px;
    font-weight: 700;
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 9px;
    color: #3f3f46;
    font-size: 15px;
    letter-spacing: 0.08em;
  }

  .status-dot {
    width: 12px;
    height: 12px;
    display: inline-block;
    border-radius: 50%;
    background: #c2f23a;
    flex: 0 0 auto;
  }

  .icon-button {
    border: 0;
    background: transparent;
    padding: 10px;
    font-size: 31px;
    line-height: 1;
    cursor: pointer;
  }

  .menu-button {
    letter-spacing: 5px;
    transform: translateY(-5px);
  }

  .content {
    width: min(
      1080px,
      calc(100% - 96px)
    );
    margin: 0 auto;
  }

  .hero {
    padding: 80px 38px 68px;
    border-bottom: 1px solid #e6e6e6;
  }

  .eyebrow,
  .small-label {
    color: #3f3f46;
    letter-spacing: 0.16em;
  }

  .eyebrow {
    font-size: 12px;
    font-weight: 800;
    text-transform: uppercase;
  }

  .hero h1 {
    margin: 26px 0 22px;
    font-size: clamp(
      48px,
      7vw,
      82px
    );
    line-height: 1;
    font-weight: 900;
    letter-spacing: -0.045em;
  }

  .hero-meta {
    color: #3f3f46;
    font-size: 19px;
    letter-spacing: 0.04em;
  }

  .hero-meta span {
    margin: 0 8px;
  }

  .section {
    padding: 52px 38px;
    border-bottom: 1px solid #e6e6e6;
  }

  /*
  |--------------------------------------------------------------------------
  | STATUS
  |--------------------------------------------------------------------------
  */

  .timeline {
    display: flex;
    align-items: flex-start;
    margin: 36px 0 0;
    padding: 0;
    list-style: none;
  }

  .timeline-item {
    display: flex;
    align-items: flex-start;
    flex: 1 1 0;
    min-width: 0;
  }

  .timeline-item:first-child {
    flex: 0 0 auto;
  }

  .timeline-step {
    width: 70px;
    flex: 0 0 70px;
    text-align: center;
  }

  /* each step is a round badge with its own icon: outlined while upcoming, black when done, lime now */
  .timeline-dot {
    width: 34px;
    height: 34px;
    display: flex;
    align-items: center;
    justify-content: center;
    margin: 0 auto 12px;
    border-radius: 50%;
    border: 1.5px solid #c8c8cf;
    background: #ffffff;
    color: #a1a1aa;
  }

  .timeline-icon {
    width: 18px;
    height: 18px;
    display: block;
  }

  .timeline-dot.done {
    border-color: #0a0a0a;
    background: #0a0a0a;
    color: #ffffff;
  }

  .timeline-dot.active {
    box-shadow: 0 0 0 4px rgba(194, 242, 58, 0.35);
    border-color: #c2f23a;
    background: #c2f23a;
    color: #0a0a0a;
  }

  .timeline-label {
    color: #3f3f46;
    font-size: 11px;
    letter-spacing: 0.05em;
  }

  .active-label {
    color: #111111;
  }

  /* the date each step was reached, under the step name */
  .timeline-date {
    display: block;
    margin-top: 6px;
    padding: 0 2px;
    color: #71717a;
    font-size: 10px;
    line-height: 1.25;
    letter-spacing: 0.02em;
    overflow-wrap: anywhere;
  }

  .timeline-date.now {
    color: #111111;
    font-weight: 700;
  }

  .estimate-card {
    margin-top: 14px;
    padding: 18px 18px 16px;
    border-radius: 16px;
    background: #f4f4f5;
  }

  .estimate-total {
    font-size: 34px;
    font-weight: 900;
    letter-spacing: -0.03em;
    line-height: 1.1;
  }

  .estimate-sub {
    margin-top: 6px;
    color: #3f3f46;
    font-size: 14px;
    font-weight: 600;
  }

  .estimate-line {
    margin-top: 8px;
    font-size: 14px;
    line-height: 1.4;
  }

  .estimate-notice {
    margin-top: 12px;
    color: #52525b;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.04em;
  }

  .estimate-download {
    margin-top: 14px;
    padding: 10px 16px;
    display: inline-block;
    border-radius: 999px;
    background: #0a0a0a;
    color: #ffffff;
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-decoration: none;
  }

  .estimate-empty {
    margin: 14px 0 0;
    font-size: 14px;
    color: #52525b;
  }

  .latest-message {
    margin-top: 14px;
    width: 100%;
    padding: 14px 16px;
    display: block;
    border: 0;
    border-radius: 16px;
    background: #f4f4f5;
    color: #111111;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .latest-message:hover {
    background: #ececee;
  }

  .latest-text {
    display: block;
    font-size: 14px;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }

  .latest-meta {
    margin-top: 8px;
    display: block;
    color: #52525b;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.08em;
  }

  .timeline-line.done {
    background: #0a0a0a;
  }

  .timeline-line {
    height: 2px;
    background: #dedee2;
    flex: 1;
    margin-top: 16px;
  }

  .current-card {
    margin-top: 42px;
    padding: 28px;
    border-radius: 24px;
    background: #f6f6f6;
  }

  .small-label {
    font-size: 12px;
    line-height: 1.4;
  }

  .current-card strong {
    display: block;
    margin-top: 10px;
    font-size: 20px;
    font-weight: 800;
    letter-spacing: -0.01em;
  }

  /*
  |--------------------------------------------------------------------------
  | BRIEF
  |--------------------------------------------------------------------------
  */

  .section-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .completion {
    color: #3f3f46;
    font-size: 11px;
    letter-spacing: 0.08em;
  }

  .brief-grid {
    display: grid;
    grid-template-columns:
      repeat(2, minmax(0, 1fr));
    column-gap: 80px;
    row-gap: 45px;
    margin-top: 48px;
  }

  .brief-item {
    min-width: 0;
  }

  .brief-value {
    margin-top: 12px;
    font-size: 20px;
    line-height: 1.35;
    overflow-wrap: anywhere;
  }

  /*
  |--------------------------------------------------------------------------
  | PROJECT FILES
  |--------------------------------------------------------------------------
  */

  .files-section {
    background: #ffffff;
  }

  .files-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 24px;
  }

  .files-count {
    margin-top: 12px;
    color: #3f3f46;
    font-size: 11px;
    letter-spacing: 0.1em;
  }

  .upload-button {
    min-height: 46px;
    padding: 0 19px;
    border: 0;
    border-radius: 23px;
    background: #000000;
    color: #ffffff;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    cursor: pointer;
  }

  .upload-button:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .hidden-file-input {
    display: none;
  }

  .category-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 32px;
  }

  .category-button {
    min-height: 35px;
    padding: 0 14px;
    border: 1px solid #dedee2;
    border-radius: 18px;
    background: #ffffff;
    color: #3f3f46;
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.08em;
    cursor: pointer;
  }

  .category-button-active {
    border-color: #000000;
    background: #000000;
    color: #3f6f00;
  }

  .category-button:disabled {
    cursor: default;
  }

  .category-help {
    margin-top: 13px;
    color: #3f3f46;
    font-size: 11px;
    line-height: 1.5;
  }

  .category-help strong {
    color: #3f3f46;
  }

  .upload-error {
    margin-top: 22px;
    padding: 15px 17px;
    border: 1px solid #d8d8dc;
    border-radius: 12px;
    background: #f7f7f7;
    font-size: 12px;
    line-height: 1.5;
  }

  .files-loading {
    margin-top: 36px;
    color: #3f3f46;
    font-size: 11px;
    letter-spacing: 0.12em;
  }

  .empty-files {
    margin-top: 34px;
    min-height: 140px;
    padding: 28px;
    display: flex;
    align-items: center;
    gap: 22px;
    border: 1px dashed #d7d7dc;
    border-radius: 20px;
    background: #fafafa;
  }

  .empty-file-icon {
    width: 50px;
    height: 50px;
    flex: 0 0 50px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 14px;
    background: #000000;
    color: #3f6f00;
    font-size: 28px;
    font-weight: 300;
  }

  .empty-files strong {
    font-size: 12px;
    letter-spacing: 0.08em;
  }

  .empty-files p {
    max-width: 440px;
    margin: 9px 0 0;
    color: #3f3f46;
    font-size: 13px;
    line-height: 1.5;
  }

  .file-list {
    margin-top: 30px;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr));
    align-items: start;
    gap: 10px;
  }

  .file-card {
    width: 100%;
    min-width: 0;
    padding: 16px;
    display: flex;
    align-items: center;
    gap: 10px;
    border: 1px solid #e1e1e5;
    border-radius: 17px;
    background: #ffffff;
    color: #111111;
    text-align: left;
    transition:
      border-color 0.15s ease,
      transform 0.15s ease;
  }

  .file-card:hover {
    border-color: #a9a9af;
    transform: translateY(-1px);
  }

  .file-card-disabled {
    opacity: 0.65;
  }

  .file-card-disabled:hover {
    border-color: #e1e1e5;
    transform: none;
  }

  .file-main {
    min-width: 0;
    flex: 1;
    padding: 0;
    display: flex;
    align-items: center;
    gap: 15px;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .file-main:disabled {
    cursor: default;
  }

  .file-download {
    flex: 0 0 auto;
    padding: 8px 11px;
    border: 1px solid #111111;
    border-radius: 999px;
    background: #111111;
    color: #ffffff;
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-decoration: none;
  }

  .file-download:hover {
    background: #c3f23d;
    color: #111111;
  }

  .file-icon {
    width: 64px;
    height: 64px;
    flex: 0 0 64px;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 13px;
    background: #f1f1f2;
    color: #222222;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.04em;
  }

  .file-info {
    min-width: 0;
    flex: 1;
  }

  .file-name {
    overflow: hidden;
    color: #111111;
    font-size: 14px;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .file-meta {
    margin-top: 8px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 7px;
    color: #3f3f46;
    font-size: 9px;
    letter-spacing: 0.08em;
  }

  .file-meta i {
    font-style: normal;
  }

  .file-icon img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .file-open {
    width: 32px;
    flex: 0 0 32px;
    padding: 0;
    border: 0;
    background: none;
    color: #3f3f46;
    font-size: 18px;
    text-align: center;
    cursor: pointer;
  }

  .file-card-shell {
    width: 100%;
    min-width: 0;
    border: 1px solid #e1e1e5;
    border-radius: 17px;
    overflow: hidden;
    background: #ffffff;
  }

  .file-card-shell .file-card {
    border: 0;
    border-radius: 0;
  }

  .file-card-shell .file-card:hover {
    border-color: transparent;
  }

  .intelligence-panel {
    padding: 18px 16px 19px;
    border-top: 1px solid #ededf0;
    background: #fafafa;
  }

  .intelligence-topline {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 18px;
  }

  .intelligence-status {
    margin-top: 8px;
    display: flex;
    align-items: center;
    gap: 7px;
    color: #3f3f46;
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.09em;
  }

  .intelligence-dot {
    width: 7px;
    height: 7px;
    flex: 0 0 7px;
    border-radius: 50%;
    background: #bdbdc3;
  }

  .intelligence-status-processing {
    color: #3f3f46;
  }

  .intelligence-status-processing .intelligence-dot {
    background: #111111;
    animation: pulse 1s infinite ease-in-out;
  }

  .intelligence-status-complete {
    color: #3f6f00;
  }

  .intelligence-status-complete .intelligence-dot {
    background: #c2f23a;
  }

  .analyze-button {
    min-height: 38px;
    padding: 0 15px;
    border: 1px solid #111111;
    border-radius: 20px;
    background: #ffffff;
    color: #111111;
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.08em;
    cursor: pointer;
  }

  .analyze-button:hover:not(:disabled) {
    background: #000000;
    color: #3f6f00;
  }

  .analyze-button:disabled {
    opacity: 0.4;
    cursor: default;
  }

  .analysis-error {
    margin-top: 15px;
    padding: 12px 14px;
    border: 1px solid #dedee2;
    border-radius: 11px;
    background: #ffffff;
    color: #3f3f46;
    font-size: 11px;
    line-height: 1.45;
  }

  .analysis-results {
    margin-top: 18px;
    padding-top: 18px;
    border-top: 1px solid #e3e3e6;
  }

  .analysis-facts {
    display: flex;
    flex-wrap: wrap;
    gap: 7px;
  }

  .analysis-facts span {
    padding: 7px 9px;
    border-radius: 8px;
    background: #eeeeef;
    color: #3f3f46;
    font-size: 8px;
    font-weight: 700;
    letter-spacing: 0.07em;
  }

  .analysis-item {
    margin-top: 20px;
  }

  .analysis-item p {
    margin: 8px 0 0;
    color: #3d3d42;
    font-size: 12px;
    line-height: 1.55;
  }

  .analysis-disclaimer {
    margin-top: 20px;
    color: #3f3f46;
    font-size: 8px;
    line-height: 1.5;
    letter-spacing: 0.09em;
  }

  .preflight-panel {
    background: #fafafa;
  }

  .preflight-status-unverified {
    color: #3f3f46;
  }

  .preflight-status-unverified .intelligence-dot {
    border: 1px solid #777780;
    background: transparent;
  }

  .preflight-status-warning {
    color: #111111;
  }

  .preflight-status-warning .intelligence-dot {
    border-radius: 0;
    background: #111111;
    transform: rotate(45deg);
  }

  .production-checks {
    margin-top: 21px;
    padding-top: 19px;
    border-top: 1px solid #e7e7ea;
  }

  .production-check {
    margin-top: 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
  }

  .production-check-name {
    color: #3f3f46;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.08em;
  }

  .production-check-value {
    display: flex;
    align-items: center;
    gap: 7px;
    color: #3f3f46;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-align: right;
  }

  .production-check-symbol {
    width: 14px;
    display: inline-flex;
    justify-content: center;
    color: #3f3f46;
    font-size: 12px;
  }

  .production-check-verified .production-check-value,
  .production-check-verified .production-check-symbol {
    color: #111111;
  }

  .production-check-warning .production-check-value,
  .production-check-warning .production-check-symbol {
    color: #111111;
  }

  .intelligence-unsupported {
    padding: 13px 16px;
    border-top: 1px solid #ededf0;
    background: #fafafa;
    color: #3f3f46;
    font-size: 8px;
    letter-spacing: 0.08em;
  }

  /*
  |--------------------------------------------------------------------------
  | BABA
  |--------------------------------------------------------------------------
  */

  .baba-section {
    margin: 0 28px;
    padding: 50px 38px 70px;
    background: #fcfcfc;
  }

  .baba-section-complete {
    border-top: 2px solid #c2f23a;
  }

  .baba-heading {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
  }

  .baba-online {
    display: flex;
    align-items: center;
    gap: 9px;
    margin-top: 16px;
    color: #3f6f00;
    font-size: 13px;
    letter-spacing: 0.12em;
  }

  .baba-online .status-dot {
    width: 11px;
    height: 11px;
  }

  .baba-mode {
    margin-top: 30px;
    padding: 15px 18px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    border: 1px solid #e5e5e5;
    border-radius: 14px;
    color: #3f3f46;
    font-size: 10px;
    letter-spacing: 0.12em;
  }

  .baba-mode span {
    color: #3f6f00;
  }

  .baba-avatar {
    width: 40px;
    height: 40px;
    flex: 0 0 40px;
    border-radius: 12px;
    background: #000000;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
  }

  .baba-avatar.large {
    width: 60px;
    height: 60px;
    flex-basis: 60px;
    border-radius: 17px;
    gap: 5px;
  }

  .baba-avatar span {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #c2f23a;
  }

  .baba-avatar.large span {
    width: 12px;
    height: 12px;
  }

  .conversation {
    margin-top: 34px;
    display: flex;
    flex-direction: column;
    gap: 22px;
  }

  .history-loading {
    padding: 20px 0;
    color: #3f3f46;
    font-size: 11px;
    letter-spacing: 0.12em;
  }

  .message-row {
    display: flex;
    width: 100%;
    min-width: 0;
  }

  .baba-row {
    align-items: flex-end;
    gap: 14px;
    justify-content: flex-start;
  }

  .user-row {
    justify-content: flex-end;
  }

  .message {
    font-size: 17px;
    line-height: 1.5;
    overflow-wrap: break-word;
    white-space: pre-wrap;
  }

  .baba-message {
    width: auto;
    max-width: min(
      680px,
      calc(100% - 54px)
    );
    padding: 16px 20px;
    border: 2px solid #000000;
    border-radius:
      22px 22px 22px 4px;
    background: #f1f8e0;
    color: #111111;
  }

  .user-message {
    width: auto;
    max-width: 72%;
    padding: 16px 20px;
    border-radius:
      22px 22px 4px 22px;
    background: #000000;
    color: #ffffff;
    font-weight: 500;
  }

  .thinking {
    min-width: 76px;
    height: 48px;
    padding: 0 20px;
    border: 2px solid #000000;
    border-radius:
      22px 22px 22px 4px;
    background: #f1f8e0;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
  }

  .thinking span {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #c2f23a;
    animation:
      pulse 1s infinite ease-in-out;
  }

  .thinking span:nth-child(2) {
    animation-delay: 0.15s;
  }

  .thinking span:nth-child(3) {
    animation-delay: 0.3s;
  }

  @keyframes pulse {
    0%,
    100% {
      opacity: 0.25;
    }

    50% {
      opacity: 1;
    }
  }

  /*
  |--------------------------------------------------------------------------
  | COMPOSER
  |--------------------------------------------------------------------------
  */

  .input-spacer {
    height: 205px;
  }

  .composer-shell {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 100;
    padding:
      14px
      max(
        24px,
        calc(
          (100vw - 1080px) / 2 +
            52px
        )
      )
      calc(
        14px +
          env(safe-area-inset-bottom)
      );
    background:
      rgba(255, 255, 255, 0.94);
    border-top: 1px solid #ededed;
    backdrop-filter: blur(18px);
    -webkit-backdrop-filter:
      blur(18px);
  }

  .composer-inner {
    display: flex;
    align-items: center;
    width: 100%;
  }

  .composer {
    flex: 1;
    min-width: 0;
    height: 72px;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 9px 8px 24px;
    border: 2px solid #000000;
    border-radius: 38px;
    background: #ffffff;
  }

  .composer:focus-within {
    box-shadow: 3px 3px 0 #c2f23a;
  }

  .composer input {
    flex: 1;
    min-width: 0;
    height: 100%;
    border: 0;
    outline: none;
    background: transparent;
    color: #111111;
    font-size: 18px;
  }

  .composer input::placeholder {
    color: #3f3f46;
  }

  .send-button {
    width: 55px;
    height: 55px;
    flex: 0 0 55px;
    border: 2px solid #000000;
    border-radius: 50%;
    background: #c2f23a;
    color: #000000;
    font-size: 27px;
    line-height: 1;
    cursor: pointer;
  }

  .send-button:disabled {
    background: #ececec;
    border-color: #d2d2d2;
    color: #ffffff;
    cursor: default;
  }

  /*
  |--------------------------------------------------------------------------
  | MOBILE
  |--------------------------------------------------------------------------
  */

  @media (max-width: 700px) {
    .timeline-step {
      width: 54px;
      flex: 0 0 54px;
    }

    .timeline-label {
      font-size: 10px;
    }

    .timeline-date {
      margin-top: 4px;
      font-size: 9px;
    }

    .hero-specs {
      gap: 10px 20px;
      font-size: 15px;
    }

    .team-link {
      padding: 8px 12px;
      font-size: 12px;
    }

    .topbar {
      height: 105px;
      padding: 0 16px;
    }

    .project-number {
      font-size: 17px;
    }

    .project-status {
      margin-top: 9px;
      font-size: 12px;
    }

    .project-status .status-dot {
      width: 9px;
      height: 9px;
    }

    .icon-button {
      font-size: 27px;
    }

    .content {
      width: 100%;
      margin: 0;
    }

    .hero {
      padding:
        42px 28px 38px;
    }

    .eyebrow {
      font-size: 13px;
    }

    .hero h1 {
      margin-top: 18px;
      margin-bottom: 15px;
      font-size: 47px;
    }

    .hero-meta {
      font-size: 15px;
    }

    .status-section {
      padding-top: 38px;
      padding-bottom: 38px;
    }

    .section {
      padding-left: 28px;
      padding-right: 28px;
    }

    .timeline {
      margin-top: 30px;
    }

    .timeline-step {
      width: 52px;
      flex-basis: 52px;
    }

    .timeline-dot {
      width: 28px;
      height: 28px;
      margin-bottom: 10px;
    }

    .timeline-icon {
      width: 15px;
      height: 15px;
    }

    .timeline-label {
      font-size: 9px;
    }

    .timeline-line {
      margin-top: 13px;
    }

    .current-card {
      margin-top: 28px;
      padding: 22px;
      border-radius: 20px;
    }

    .current-card strong {
      margin-top: 13px;
      font-size: 17px;
    }

    .brief-section {
      padding-top: 38px;
      padding-bottom: 40px;
    }

    .brief-grid {
      column-gap: 34px;
      row-gap: 34px;
      margin-top: 36px;
    }

    .brief-value {
      font-size: 17px;
      line-height: 1.4;
    }

    /*
    | FILES MOBILE
    */

    .files-section {
      padding-top: 38px;
      padding-bottom: 42px;
    }

    .files-heading {
      align-items: flex-start;
    }

    .upload-button {
      min-height: 42px;
      padding: 0 15px;
      font-size: 9px;
    }

    .category-row {
      margin-top: 26px;
      gap: 7px;
    }

    .category-button {
      min-height: 32px;
      padding: 0 11px;
      font-size: 8px;
    }

    .empty-files {
      margin-top: 28px;
      min-height: 120px;
      padding: 22px;
      gap: 16px;
    }

    .empty-file-icon {
      width: 44px;
      height: 44px;
      flex-basis: 44px;
      border-radius: 12px;
      font-size: 24px;
    }

    .empty-files p {
      font-size: 12px;
    }

    .file-list {
      margin-top: 26px;
    }

    .file-card {
      padding: 13px;
      gap: 12px;
      border-radius: 15px;
    }

    .file-icon {
      width: 52px;
      height: 52px;
      flex-basis: 52px;
      border-radius: 11px;
      font-size: 9px;
    }

    .file-main {
      gap: 12px;
    }

    .file-name {
      font-size: 13px;
    }

    .file-meta {
      margin-top: 7px;
      font-size: 8px;
    }

    .file-card-shell {
      border-radius: 15px;
    }

    .intelligence-panel {
      padding: 16px 13px 17px;
    }

    .intelligence-topline {
      align-items: flex-start;
      gap: 12px;
    }

    .analyze-button {
      min-height: 35px;
      padding: 0 11px;
      font-size: 8px;
    }

    .analysis-item p {
      font-size: 11px;
    }

    /*
    | BABA MOBILE
    */

    .baba-section {
      margin: 0;
      padding:
        34px 20px 48px;
      border-top:
        1px solid #ededed;
    }

    .baba-section-complete {
      border-top:
        2px solid #c2f23a;
    }

    .baba-heading {
      padding: 0 8px;
    }

    .baba-mode {
      margin-top: 24px;
    }

    .baba-avatar.large {
      width: 54px;
      height: 54px;
      flex-basis: 54px;
      border-radius: 16px;
    }

    .conversation {
      margin-top: 28px;
      gap: 18px;
    }

    .baba-row {
      gap: 10px;
      align-items: flex-end;
    }

    .baba-avatar {
      width: 34px;
      height: 34px;
      flex-basis: 34px;
      border-radius: 10px;
    }

    .baba-avatar span {
      width: 7px;
      height: 7px;
    }

    .message {
      font-size: 16px;
      line-height: 1.45;
    }

    .baba-message {
      max-width:
        calc(100% - 44px);
      padding: 14px 16px;
      border-radius:
        20px 20px 20px 4px;
    }

    .user-message {
      max-width: 82%;
      padding: 14px 16px;
      border-radius:
        20px 20px 4px 20px;
    }

    .input-spacer {
      height: 180px;
    }

    .composer-shell {
      padding:
        10px
        14px
        calc(
          10px +
            env(
              safe-area-inset-bottom
            )
        );
    }

    .composer-inner {
      width: 100%;
    }

    .composer {
      height: 62px;
      padding-left: 18px;
      border-radius: 32px;
    }

    .composer input {
      font-size: 16px;
    }

    .send-button {
      width: 47px;
      height: 47px;
      flex-basis: 47px;
      font-size: 23px;
    }
  }

  @media (max-width: 390px) {
    .hero {
      padding-left: 22px;
      padding-right: 22px;
    }

    .section {
      padding-left: 22px;
      padding-right: 22px;
    }

    .hero h1 {
      font-size: 42px;
    }

    .brief-grid {
      column-gap: 24px;
    }

    .files-heading {
      gap: 12px;
    }

    .upload-button {
      padding: 0 12px;
    }

    .category-button {
      padding: 0 9px;
    }

    .baba-section {
      padding-left: 14px;
      padding-right: 14px;
    }

    .user-message {
      max-width: 86%;
    }

    .composer-shell {
      padding-left: 10px;
      padding-right: 10px;
    }

    .composer {
      padding-left: 15px;
    }
  }

  /*
  |--------------------------------------------------------------------------
  | WORKSPACE LAYOUT (hero, tabs, project beside chat)
  |--------------------------------------------------------------------------
  | Kept last so it wins over the older single-column styles above.
  */

  .page {
    background: #fafafa;
    padding-bottom: 24px;
  }

  .content {
    width: min(1280px, calc(100% - 32px));
    margin-left: auto;
    margin-right: auto;
  }

  .topbar {
    height: 64px;
    margin-top: 8px;
  }

  .ask-fab {
    position: fixed;
    right: 16px;
    bottom: calc(16px + env(safe-area-inset-bottom));
    z-index: 90;
    height: 48px;
    padding: 0 22px;
    border: 2px solid #000000;
    border-radius: 999px;
    background: #c2f23a;
    color: #000000;
    font-size: 15px;
    font-weight: 800;
    cursor: pointer;
    box-shadow: 3px 3px 0 #000000;
  }

  @media (min-width: 1024px) {
    .ask-fab {
      display: none;
    }
  }

  .hero {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 20px;
    padding: 28px 0 18px;
    border-bottom: 0;
  }

  .hero h1 {
    margin: 0 0 12px;
    font-size: clamp(32px, 5vw, 56px);
    line-height: 1.02;
    letter-spacing: -0.035em;
  }

  .hero-status {
    display: flex;
    align-items: center;
    gap: 9px;
    font-size: 15px;
    font-weight: 700;
    color: #3f6f00;
  }

  .hero-meta-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 26px;
    margin: 18px 0 0;
    padding: 0;
    list-style: none;
    font-size: 15px;
    font-weight: 700;
  }

  .hero-meta-row span {
    display: block;
    color: #6b6b73;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .hero-image {
    width: 150px;
    height: 110px;
    border-radius: 20px;
    background: #f1f1f3;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .hero-image img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .tabs {
    display: flex;
    gap: 26px;
    border-bottom: 1px solid #e4e4e7;
    margin-bottom: 20px;
    overflow-x: auto;
  }

  .tab {
    border: 0;
    background: transparent;
    padding: 14px 2px 13px;
    border-bottom: 3px solid transparent;
    color: #52525b;
    font-size: 15px;
    font-weight: 700;
    cursor: pointer;
    white-space: nowrap;
  }

  .tab-active {
    color: #000000;
    border-bottom-color: #c2f23a;
  }

  .tab-count {
    margin-left: 7px;
    padding: 2px 8px;
    border-radius: 999px;
    background: #ececef;
    font-size: 12px;
  }

  .workspace {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 20px;
    align-items: start;
  }

  .left-col,
  .main-col {
    min-width: 0;
  }

  .main-col .section {
    margin-bottom: 18px;
    padding: 24px;
    border: 1px solid #e8e8ec;
    border-radius: 24px;
    background: #ffffff;
  }

  .main-col .timeline {
    margin-top: 26px;
  }

  .main-col .current-card {
    margin-top: 28px;
    padding: 20px 22px;
    border-radius: 18px;
  }

  .main-col .brief-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    margin-top: 22px;
  }

  .main-col .brief-item {
    padding: 14px 16px;
    border-radius: 16px;
    background: #f6f6f7;
  }

  .main-col .brief-value {
    margin-top: 6px;
    font-size: 17px;
    font-weight: 700;
  }

  .chat-col {
    min-width: 0;
    padding-bottom: 120px;
  }

  .chat-col .baba-section {
    margin: 0;
    padding: 24px 18px 28px;
    border-top: 0;
    background: transparent;
  }

  .workspace[data-tab="files"] .status-section,
  .workspace[data-tab="files"] .latest-section,
  .workspace[data-tab="files"] .estimate-section,
  .workspace[data-tab="files"] .brief-section {
    display: none;
  }

  /* the history shows only on its own tab */
  .activity-section {
    display: none;
  }

  .workspace[data-tab="activity"] .status-section,
  .workspace[data-tab="activity"] .latest-section,
  .workspace[data-tab="activity"] .estimate-section,
  .workspace[data-tab="activity"] .brief-section,
  .workspace[data-tab="activity"] .files-section {
    display: none;
  }

  .workspace[data-tab="activity"] .activity-section {
    display: block;
  }

  .activity-list {
    list-style: none;
    margin: 20px 0 0;
    padding: 0;
  }

  .activity-item {
    position: relative;
    display: flex;
    gap: 14px;
    padding: 0 0 22px;
  }

  .activity-item:not(:last-child)::before {
    content: "";
    position: absolute;
    left: 6px;
    top: 18px;
    bottom: 0;
    width: 2px;
    background: #e4e4e7;
  }

  .activity-dot {
    flex: 0 0 14px;
    width: 14px;
    height: 14px;
    margin-top: 5px;
    border-radius: 50%;
    background: #c2f23a;
    border: 2px solid #000000;
  }

  .activity-text {
    font-size: 16px;
    font-weight: 700;
    line-height: 1.35;
  }

  .activity-date {
    margin-top: 3px;
    color: #6b6b73;
    font-size: 13px;
  }

  .activity-empty {
    margin: 18px 0 0;
    color: #52525b;
    font-size: 15px;
  }

  /* phone and tablet: the tabs switch between the project and the chat */
  @media (max-width: 1023px) {
    .workspace[data-tab="chat"] .main-col,
    .workspace:not([data-tab="chat"]) .chat-col {
      display: none;
    }
  }

  /* wide screens: the chat sits beside the project, always visible */
  @media (min-width: 1024px) {
    /* the chat is already open beside the page, so the preview would only
       point at what is on screen */
    .latest-section {
      display: none;
    }

    .content {
      width: min(1280px, calc(100% - 64px));
    }

    .page {
      padding-bottom: 40px;
    }

    .tab-chat {
      display: none;
    }

    .workspace {
      grid-template-columns: minmax(0, 1fr) 420px;
      gap: 24px;
    }

    .main-col .brief-grid {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .hero-image {
      width: 230px;
      height: 150px;
    }

    .chat-col {
      position: sticky;
      top: 16px;
      /* the site header and project bar sit above it on load (about 148px),
         so it is sized to leave the message box in view without scrolling */
      height: calc(100vh - 168px);
      min-height: 460px;
      display: flex;
      flex-direction: column;
      padding-bottom: 0;
      border: 2px solid #000000;
      border-radius: 28px;
      background: #ffffff;
      overflow: hidden;
    }

    .chat-col .baba-section {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
    }

    .chat-col .composer-shell {
      position: static;
      padding: 12px 14px;
      background: #ffffff;
      border-top: 1px solid #ededed;
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
    }

    .chat-col .composer {
      height: 56px;
    }

    .chat-col .send-button {
      width: 42px;
      height: 42px;
      flex-basis: 42px;
      font-size: 21px;
    }

    .chat-col .composer input {
      font-size: 16px;
    }

    .chat-col .message {
      font-size: 16px;
    }

    .chat-col .user-message {
      max-width: 85%;
    }
  }

  /* very wide screens: a roomier chat */
  @media (min-width: 1440px) {
    .workspace {
      grid-template-columns: minmax(0, 1fr) 480px;
    }
  }

  /* tablet: project and chat switch with the tabs, centred and not too wide */
  @media (min-width: 701px) and (max-width: 1023px) {
    .content {
      width: min(860px, calc(100% - 48px));
    }

    .hero {
      padding: 32px 0 20px;
    }

    .hero-image {
      width: 190px;
      height: 130px;
    }

    .main-col .brief-grid {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .chat-col {
      max-width: 720px;
      margin: 0 auto;
      width: 100%;
    }

    .chat-col .composer-shell {
      padding-left: max(24px, calc((100vw - 720px) / 2));
      padding-right: max(24px, calc((100vw - 720px) / 2));
    }
  }

  /* phone */
  @media (max-width: 700px) {
    .page {
      overflow-x: clip;
    }

    .content {
      width: calc(100% - 28px);
    }

    .hero {
      gap: 14px;
      padding: 20px 0 14px;
    }

    .hero h1 {
      font-size: 30px;
    }

    .hero-image {
      width: 84px;
      height: 84px;
      border-radius: 16px;
    }

    .hero-meta-row {
      margin-top: 12px;
      gap: 6px 18px;
      font-size: 14px;
    }

    .tabs {
      gap: 0;
    }

    .tab {
      flex: 1;
      min-height: 46px;
      padding: 12px 6px;
      text-align: center;
    }

    .main-col .section {
      margin-bottom: 14px;
      padding: 18px 16px;
      border-radius: 20px;
    }

    .main-col .brief-grid {
      gap: 10px;
    }

    .main-col .brief-item {
      padding: 12px 14px;
    }

    .main-col .brief-value {
      font-size: 15px;
    }

    .main-col .current-card strong {
      font-size: 17px;
    }

    .chat-col .baba-section {
      padding: 20px 4px 24px;
    }

    .chat-col .composer-shell {
      padding: 10px 12px calc(10px + env(safe-area-inset-bottom));
    }
  }

  /* small phones */
  @media (max-width: 380px) {
    .hero h1 {
      font-size: 26px;
    }

    .hero-image {
      width: 68px;
      height: 68px;
    }

    .main-col .brief-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }
`;
