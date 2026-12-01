export type PostTemplateId =
  | "today-architect"
  | "countdown-noir"
  | "tomorrow-editorial"
  | "swiss-timetable"
  | "royal-series"
  | "slate-paper"
  | "mono-statement"
  | "stone-masthead"
  | "revision"
  | "online-live";

export type AspectRatioId = "4:5" | "1:1" | "9:16";

export const POST_ITEM_LABELS = {
  logo: "Logo",
  eyebrow: "Batch label",
  subhead: "Main heading",
  topic: "Lesson title",
  heroCaption: "Focal label",
  heroWord: "Focal word or number",
  scheduleLine1: "Schedule line 1",
  scheduleLine2: "Schedule line 2",
  highlight: "Highlight",
  platforms: "Platform details",
  timetable: "Timetable",
  teacherName: "Teacher name",
  subject: "Subject",
  voicePhone: "Phone number",
  whatsappPhone: "WhatsApp number",
  website: "Website",
  photo: "Photo",
} as const;

export type PostItemId = keyof typeof POST_ITEM_LABELS;
export type PostItemOffset = { x: number; y: number };
export type PostItemPositions = Partial<Record<Exclude<PostItemId, "photo">, PostItemOffset>>;

export interface ScheduleSlotRow {
  center: string;
  hall: string;
  time: string;
}

export interface PostState {
  templateId: PostTemplateId;
  aspect: AspectRatioId;
  itemPositions?: Partial<Record<AspectRatioId, PostItemPositions>>;
  photoUrl: string;
  photoScale: number; // 100..145
  photoOffsetX: number; // -20..20
  photoOffsetY: number; // -20..20
  overlayStrength: number; // 0..100
  headlineScale: number; // 75..125
  accentColor: string;
  eyebrow: string;
  subhead: string;
  topic: string;
  heroWord: string;
  heroCaption: string;
  scheduleLine1: string;
  scheduleLine2: string;
  badgeText: string;
  platformLine1: string;
  platformLine2: string;
  teacherName: string;
  subjectLabel: string;
  voicePhone: string;
  whatsappPhone: string;
  website: string;
  showLogo: boolean;
  showPlatforms: boolean;
  showFooter: boolean;
  timetableRows: ScheduleSlotRow[];
}

export interface SirPhotoOption {
  id: string;
  label: string;
  hint: string;
  url: string;
  tone: "dark" | "light";
  side?: "left" | "right";
}

export const SIR_PHOTOS: SirPhotoOption[] = [
  { id: "class-revision-study", label: "Study Desk", hint: "Olive shirt · Pen and notebook", url: "/images/post-templates/class-revision-study.webp", tone: "light", side: "left" },
  { id: "class-live-studio", label: "Online Studio", hint: "Denim overshirt · Headphones", url: "/images/post-templates/class-live-studio.webp", tone: "dark", side: "right" },
  { id: "class-library-reading", label: "Library Reading", hint: "Rust cardigan · Reading in profile", url: "/images/post-templates/class-library-reading.webp", tone: "dark", side: "right" },
  { id: "class-balcony", label: "Balcony Daylight", hint: "Sage polo · Outdoor portrait", url: "/images/post-templates/class-balcony.webp", tone: "light", side: "right" },
  { id: "class-lesson-board", label: "Classroom Teaching", hint: "Rolled sleeves · Chalkboard", url: "/images/post-templates/class-lesson-board.webp", tone: "dark", side: "right" },
  { id: "class-timetable-daylight", label: "Daylit Classroom", hint: "Linen jacket · Notebook", url: "/images/post-templates/class-timetable-daylight.webp", tone: "light", side: "right" },
  { id: "class-countdown-seated", label: "Seated Studio", hint: "Maroon sweater · Seated", url: "/images/post-templates/class-countdown-seated.webp", tone: "dark", side: "right" },
  { id: "seminar-today", label: "Concrete Hall", hint: "Black coat · Center portrait", url: "/images/post-templates/seminar-today.webp", tone: "dark" },
  { id: "seminar-tomorrow", label: "Forest Close-Up", hint: "Warm side profile · Left", url: "/images/post-templates/seminar-tomorrow.webp", tone: "dark", side: "left" },
  { id: "sir-t5", label: "Royal Studio", hint: "Grey blazer · Lecturing", url: "/images/post-templates/sir-t5.jpg", tone: "dark", side: "right" },
  { id: "sir-t7", label: "Leica Monochrome", hint: "Pure B&W studio", url: "/images/post-templates/sir-t7.jpg", tone: "dark", side: "right" },
  { id: "sir-original", label: "Website Portrait", hint: "Navy blazer · Transparent background", url: "/images/sir-hero-color.webp", tone: "light" },
];

export const ACCENT_SWATCHES = [
  { name: "Alabaster", hex: "#E6E4DC" },
  { name: "Ink Black", hex: "#16181D" },
  { name: "Crimson", hex: "#B91C1C" },
  { name: "Royal Blue", hex: "#1D4ED8" },
  { name: "Antique Gold", hex: "#D4A853" },
  { name: "Olive Sage", hex: "#8A9473" },
  { name: "Forest", hex: "#15803D" },
];

export const ASPECT_DIMENSIONS: Record<AspectRatioId, { width: number; height: number; label: string; hint: string }> = {
  "4:5": { width: 1080, height: 1350, label: "4:5 Feed", hint: "Instagram / FB (1080×1350)" },
  "1:1": { width: 1080, height: 1080, label: "1:1 Square", hint: "Square Post (1080×1080)" },
  "9:16": { width: 1080, height: 1920, label: "9:16 Story", hint: "Status / Story (1080×1920)" },
};

export interface TemplateMeta {
  id: PostTemplateId;
  name: string;
  sinhalaName: string;
  defaultPhoto: string;
  defaultAccent: string;
  defaults: Partial<PostState>;
}

export const DEFAULT_TIMETABLE_ROWS: ScheduleSlotRow[] = [
  { center: "පානදුර", hall: "සක්යා (Sakya)", time: "ඉරිදා · ප.ව. 2.30 – 6.00" },
  { center: "හොරණ", hall: "විදුල (Widula)", time: "අඟහරුවාදා · ප.ව. 3.30 – 6.30" },
  { center: "මතුගම", hall: "පැනෝලා (Panola)", time: "සෙනසුරාදා · පෙ.ව. 10.30 – 1.30" },
  { center: "කළුතර", hall: "රසන්යා (Rasanya)", time: "ඉරිදා · පෙ.ව. 8.00 – 11.00" },
  { center: "Online", hall: "Zoom Live + Recordings", time: "ලංකාවටම සජීවීව" },
];

export const POST_TEMPLATES: TemplateMeta[] = [
  {
    id: "today-architect",
    name: "Today",
    sinhalaName: "අද",
    defaultPhoto: "/images/post-templates/seminar-today.webp",
    defaultAccent: "#E6E4DC",
    defaults: {
      photoUrl: "/images/post-templates/seminar-today.webp",
      accentColor: "#E6E4DC",
      overlayStrength: 6,
      eyebrow: "2027 ADVANCED LEVEL",
      subhead: "FREE SEMINAR",
      topic: "ඛණ්ඩාංක ජ්‍යාමිතිය",
      heroWord: "අද",
      heroCaption: "",
      scheduleLine1: "රාත්‍රී 7.00 සිට",
      scheduleLine2: "9.00 දක්වා",
      badgeText: "ලංකාවටම නොමිලේ",
      platformLine1: "Zoom සහ @HasithaCmaths",
      platformLine2: "YouTube නාලිකාව ඔස්සේ සජීවීව",
    },
  },
  {
    id: "countdown-noir",
    name: "Countdown",
    sinhalaName: "තව දින",
    defaultPhoto: "/images/post-templates/class-countdown-seated.webp",
    defaultAccent: "#B72B36",
    defaults: {
      photoUrl: "/images/post-templates/class-countdown-seated.webp",
      accentColor: "#B72B36",
      overlayStrength: 8,
      eyebrow: "2027 ADVANCED LEVEL",
      subhead: "FREE SEMINAR",
      topic: "ඛණ්ඩාංක ජ්‍යාමිතිය",
      heroCaption: "තව දින",
      heroWord: "03",
      scheduleLine1: "සෑම සිකුරාදා දිනකම",
      scheduleLine2: "රාත්‍රී 7.00 සිට 9.00 දක්වා",
      badgeText: "ලංකාවටම නොමිලේ",
      platformLine1: "Zoom සහ @HasithaCmaths YouTube",
      platformLine2: "නාලිකාව ඔස්සේ සජීවීව",
    },
  },
  {
    id: "tomorrow-editorial",
    name: "Tomorrow",
    sinhalaName: "හෙට",
    defaultPhoto: "/images/post-templates/seminar-tomorrow.webp",
    defaultAccent: "#A9AB75",
    defaults: {
      photoUrl: "/images/post-templates/seminar-tomorrow.webp",
      accentColor: "#A9AB75",
      overlayStrength: 0,
      eyebrow: "2027 ADVANCED LEVEL",
      subhead: "FREE SEMINAR",
      topic: "ඛණ්ඩාංක ජ්‍යාමිතිය",
      heroCaption: "",
      heroWord: "හෙට",
      scheduleLine1: "රාත්‍රී 7.00 සිට 9.00 දක්වා",
      scheduleLine2: "",
      badgeText: "ලංකාවටම නොමිලේ",
      platformLine1: "Zoom සහ @HasithaCmaths",
      platformLine2: "YouTube නාලිකාව ඔස්සේ සජීවීව",
    },
  },
  {
    id: "swiss-timetable",
    name: "Class Timetable",
    sinhalaName: "කාලසටහන",
    defaultPhoto: "/images/post-templates/class-timetable-daylight.webp",
    defaultAccent: "#326451",
    defaults: {
      photoUrl: "/images/post-templates/class-timetable-daylight.webp",
      accentColor: "#326451",
      overlayStrength: 0,
      eyebrow: "COMBINED MATHEMATICS",
      subhead: "2027 INTAKE",
      topic: "නව පන්ති කාලසටහන",
      heroCaption: "",
      heroWord: "2027 A/L",
      scheduleLine1: "භෞතික හා දිවයින පුරා Online පන්ති",
      scheduleLine2: "",
      badgeText: "ලියාපදිංචිය දැන් ඇරඹුණා",
      platformLine1: "hasithamathx.lk වෙබ් අඩවියෙන්",
      platformLine2: "නොමිලේ ලියාපදිංචි වන්න",
    },
  },
  {
    id: "royal-series",
    name: "Series Launch",
    sinhalaName: "නව ඒකකය",
    defaultPhoto: "/images/post-templates/class-lesson-board.webp",
    defaultAccent: "#A7D0ED",
    defaults: {
      photoUrl: "/images/post-templates/class-lesson-board.webp",
      accentColor: "#A7D0ED",
      overlayStrength: 4,
      eyebrow: "2027 ADVANCED LEVEL",
      subhead: "FREE SEMINAR",
      topic: "ඛණ්ඩාංක ජ්‍යාමිතිය",
      heroCaption: "",
      heroWord: "දෙසැම්බර් 04 සිට",
      scheduleLine1: "සෑම සිකුරාදා දිනකම",
      scheduleLine2: "රාත්‍රී 7.00 සිට 9.00 දක්වා",
      badgeText: "ලංකාවටම නොමිලේ",
      platformLine1: "@HasithaCmaths YouTube",
      platformLine2: "Zoom සහ YouTube ඔස්සේ සජීවීව",
    },
  },
  {
    id: "slate-paper",
    name: "Paper Class",
    sinhalaName: "ප්‍රශ්න පත්‍ර පන්තිය",
    defaultPhoto: "/images/post-templates/sir-t5.jpg",
    defaultAccent: "#F5C34D",
    defaults: {
      photoUrl: "/images/post-templates/sir-t5.jpg",
      accentColor: "#F5C34D",
      overlayStrength: 8,
      eyebrow: "2027 A/L COMBINED MATHS",
      subhead: "PAPER CLASS",
      topic: "ප්‍රශ්න පත්‍ර සාකච්ඡාව",
      heroCaption: "PAPER 05",
      heroWord: "සතිපතා",
      scheduleLine1: "භෞතික පන්ති සහ Online Timed",
      scheduleLine2: "සෑම බදාදා දිනකම · ප.ව. 2.30 – 5.00",
      badgeText: "ලකුණු හා Rank එසැණින්",
      platformLine1: "සක්යා · විදුල · පැනෝලා · රසන්යා",
      platformLine2: "hasithamathx.lk ඔස්සේ Online",
    },
  },
  {
    id: "mono-statement",
    name: "Announcement",
    sinhalaName: "විශේෂ දැන්වීම",
    defaultPhoto: "/images/post-templates/sir-t7.jpg",
    defaultAccent: "#E34743",
    defaults: {
      photoUrl: "/images/post-templates/sir-t7.jpg",
      accentColor: "#E34743",
      overlayStrength: 2,
      eyebrow: "SPECIAL ANNOUNCEMENT",
      subhead: "COMBINED MATHS",
      topic: "විශේෂ පුනරීක්ෂණ වැඩසටහන",
      heroCaption: "2027 A/L",
      heroWord: "මේ සෙනසුරාදා",
      scheduleLine1: "පෙ.ව. 8.00 සිට ප.ව. 1.00 දක්වා",
      scheduleLine2: "සියලුම සිසුන් අනිවාර්යයෙන් සහභාගී වන්න",
      badgeText: "සජීවීව සහ භෞතිකව",
      platformLine1: "hasithamathx.lk · @HasithaCmaths",
      platformLine2: "",
    },
  },
  {
    id: "stone-masthead",
    name: "New Intake",
    sinhalaName: "නව පන්ති",
    defaultPhoto: "/images/sir-hero-color.webp",
    defaultAccent: "#FFE171",
    defaults: {
      photoUrl: "/images/sir-hero-color.webp",
      accentColor: "#FFE171",
      overlayStrength: 0,
      eyebrow: "G.C.E. ADVANCED LEVEL",
      subhead: "2028 A/L THEORY",
      topic: "නව පන්ති ආරම්භය",
      heroCaption: "ආරම්භක දිනය",
      heroWord: "දෙසැම්බර් 06",
      scheduleLine1: "පානදුර · හොරණ · මතුගම · කළුතර",
      scheduleLine2: "සහ දිවයින පුරා Online සජීවී පන්ති",
      badgeText: "දැන්ම ලියාපදිංචි වන්න",
      platformLine1: "Zoom Live · HD Recordings · Printed Tutes",
      platformLine2: "",
    },
  },
  {
    id: "revision",
    name: "Revision",
    sinhalaName: "පුනරීක්ෂණ පන්තිය",
    defaultPhoto: "/images/post-templates/class-revision-study.webp",
    defaultAccent: "#643D64",
    defaults: {
      photoUrl: "/images/post-templates/class-revision-study.webp",
      accentColor: "#643D64",
      overlayStrength: 0,
      eyebrow: "A/L COMBINED MATHS",
      subhead: "REVISION",
      topic: "සතිපතා පුනරීක්ෂණය",
      heroCaption: "",
      heroWord: "2027 A/L",
      scheduleLine1: "භෞතික හා Online පන්ති",
      scheduleLine2: "",
      badgeText: "දැන්ම ලියාපදිංචි වන්න",
      platformLine1: "hasithamathx.lk ඔස්සේ",
      platformLine2: "",
    },
  },
  {
    id: "online-live",
    name: "Live Class",
    sinhalaName: "සජීවී පන්තිය",
    defaultPhoto: "/images/post-templates/class-live-studio.webp",
    defaultAccent: "#F2BB68",
    defaults: {
      photoUrl: "/images/post-templates/class-live-studio.webp",
      accentColor: "#F2BB68",
      overlayStrength: 4,
      eyebrow: "2027 A/L COMBINED MATHS",
      subhead: "ONLINE CLASS",
      topic: "ඛණ්ඩාංක ජ්‍යාමිතිය",
      heroCaption: "",
      heroWord: "සජීවීව",
      scheduleLine1: "සිකුරාදා රාත්‍රී 7.00ට",
      scheduleLine2: "",
      badgeText: "ලංකාවටම නොමිලේ",
      platformLine1: "Zoom සහ @HasithaCmaths",
      platformLine2: "YouTube ඔස්සේ සජීවීව",
    },
  },
];

export function createInitialPostState(opts?: {
  voicePhone?: string;
  whatsappPhone?: string;
  teacherName?: string;
  timetableRows?: ScheduleSlotRow[];
}): PostState {
  const t = POST_TEMPLATES[0];
  return {
    templateId: t.id,
    aspect: "4:5",
    photoUrl: t.defaultPhoto,
    photoScale: 100,
    photoOffsetX: 0,
    photoOffsetY: 0,
    overlayStrength: t.defaults.overlayStrength ?? 35,
    headlineScale: 100,
    accentColor: t.defaultAccent,
    eyebrow: t.defaults.eyebrow ?? "2027 ADVANCED LEVEL",
    subhead: t.defaults.subhead ?? "FREE SEMINAR",
    topic: t.defaults.topic ?? "ඛණ්ඩාංක ජ්‍යාමිතිය",
    heroWord: t.defaults.heroWord ?? "අද",
    heroCaption: t.defaults.heroCaption ?? "",
    scheduleLine1: t.defaults.scheduleLine1 ?? "රාත්‍රී 7.00 සිට",
    scheduleLine2: t.defaults.scheduleLine2 ?? "9.00 දක්වා",
    badgeText: t.defaults.badgeText ?? "ලංකාවටම නොමිලේ",
    platformLine1: t.defaults.platformLine1 ?? "Zoom සහ @HasithaCmaths",
    platformLine2: t.defaults.platformLine2 ?? "YouTube නාලිකාව ඔස්සේ සජීවීව",
    teacherName: opts?.teacherName || "Hasitha Madusanka",
    subjectLabel: "COMBINED MATHS",
    voicePhone: opts?.voicePhone || "077 265 4198",
    whatsappPhone: opts?.whatsappPhone || "070 339 9339",
    website: "hasithamathx.lk",
    showLogo: true,
    showPlatforms: true,
    showFooter: true,
    timetableRows: opts?.timetableRows?.length ? opts.timetableRows : DEFAULT_TIMETABLE_ROWS,
  };
}
