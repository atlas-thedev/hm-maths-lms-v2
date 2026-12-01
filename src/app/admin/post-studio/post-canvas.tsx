"use client";

import React from "react";
import { Globe, MessageCircle, Phone, Video, Youtube } from "lucide-react";
import { ASPECT_DIMENSIONS, SIR_PHOTOS, type PostItemId, type PostState } from "./templates";
import styles from "./post-canvas.module.css";

type ArtProps = { state: PostState; logoUrl?: string | null };

function postItem(state: PostState, id: Exclude<PostItemId, "photo">) {
  const offset = state.itemPositions?.[state.aspect]?.[id];
  return {
    "data-post-item": id,
    style: offset && (offset.x || offset.y) ? { translate: `${offset.x}px ${offset.y}px` } : undefined,
  };
}

function Photo({
  state,
  position,
  contain = false,
  side = "right",
}: {
  state: PostState;
  position: string;
  contain?: boolean;
  side?: "left" | "right" | "center";
}) {
  const portraitSide = SIR_PHOTOS.find((photo) => photo.url === state.photoUrl)?.side;
  const flip = side !== "center" && portraitSide && side !== portraitSide;
  const [horizontal, vertical] = position.split(" ");
  const mirroredPosition = horizontal.endsWith("%")
    ? `${100 - Number.parseFloat(horizontal)}%`
    : horizontal === "right" ? "left" : horizontal === "left" ? "right" : horizontal;
  const scale = state.photoScale / 100;
  return (
    <div className={styles.photo} data-post-item="photo">
      <img
        src={state.photoUrl}
        alt={state.teacherName}
        crossOrigin="anonymous"
        style={{
          objectFit: contain ? "contain" : "cover",
          objectPosition: flip ? `${mirroredPosition} ${vertical}` : position,
          transform: `translate(${state.photoOffsetX}%, ${state.photoOffsetY}%) scale(${flip ? -scale : scale}, ${scale})`,
        }}
      />
      <div className={styles.photoShade} aria-hidden="true" />
    </div>
  );
}

function Header({ state, logoUrl }: ArtProps) {
  if ((!state.showLogo || !logoUrl) && !state.eyebrow) return null;
  return (
    <header className={styles.header}>
      {state.showLogo && logoUrl && (
        <img {...postItem(state, "logo")} className={styles.logo} src={logoUrl} alt="HM Maths" crossOrigin="anonymous" />
      )}
      {state.eyebrow && <p {...postItem(state, "eyebrow")} className={styles.eyebrow}>{state.eyebrow}</p>}
    </header>
  );
}

function Title({ state }: { state: PostState }) {
  return (
    <div className={styles.title}>
      {state.subhead && <p {...postItem(state, "subhead")} className={styles.subhead}>{state.subhead}</p>}
      {state.topic && <p {...postItem(state, "topic")} className={styles.topic}>{state.topic}</p>}
    </div>
  );
}

function Focal({ state }: { state: PostState }) {
  const word = state.heroWord.trim();
  const length = Array.from(word).length;
  const fit = length > 15 ? 0.55 : length > 8 ? 0.7 : length > 5 ? 0.84 : 1;
  const countdownDigits = state.templateId === "countdown-noir" && /^\d{1,3}$/.test(word);
  if (!word && !state.heroCaption) return null;
  return (
    <div className={styles.focal} style={{ "--focal-fit": countdownDigits && length === 3 ? 0.73 : fit } as React.CSSProperties}>
      {state.heroCaption && <p {...postItem(state, "heroCaption")} className={styles.caption}>{state.heroCaption}</p>}
      {word && (
        <p {...postItem(state, "heroWord")} className={`${styles.hero}${countdownDigits ? ` ${styles.digits}` : ""}`}>
          {countdownDigits ? [...word].map((digit, index) => <span key={index}>{digit}</span>) : word}
        </p>
      )}
    </div>
  );
}

function Schedule({ state }: { state: PostState }) {
  if (!state.scheduleLine1 && !state.scheduleLine2) return null;
  return (
    <div className={styles.schedule}>
      {state.scheduleLine1 && <p {...postItem(state, "scheduleLine1")}>{state.scheduleLine1}</p>}
      {state.scheduleLine2 && <p {...postItem(state, "scheduleLine2")}>{state.scheduleLine2}</p>}
    </div>
  );
}

function Highlight({ state }: { state: PostState }) {
  return state.badgeText ? <p {...postItem(state, "highlight")} className={styles.highlight}>{state.badgeText}</p> : null;
}

function Platforms({ state }: { state: PostState }) {
  if (!state.showPlatforms || (!state.platformLine1 && !state.platformLine2)) return null;
  const channels = `${state.platformLine1} ${state.platformLine2}`;
  const isSeminar = ["today-architect", "countdown-noir", "tomorrow-editorial", "royal-series", "online-live"].includes(state.templateId);
  const zoom = isSeminar && /\bzoom\b/i.test(channels);
  const youtube = isSeminar && /\byoutube\b/i.test(channels);
  return (
    <div {...postItem(state, "platforms")} className={styles.platforms}>
      {(zoom || youtube) && (
        <div className={styles.platformIcons} aria-hidden="true">
          {zoom && <Video className={styles.zoom} />}
          {youtube && <Youtube className={styles.youtube} />}
        </div>
      )}
      <div>
        {state.platformLine1 && <p>{state.platformLine1}</p>}
        {state.platformLine2 && <p>{state.platformLine2}</p>}
      </div>
    </div>
  );
}

function Signature({ state }: { state: PostState }) {
  return (
    <div className={styles.signature}>
      {state.teacherName && <p {...postItem(state, "teacherName")}>{state.teacherName}</p>}
      {state.subjectLabel && <span {...postItem(state, "subject")}>{state.subjectLabel}</span>}
    </div>
  );
}

function Footer({ state }: { state: PostState }) {
  if (!state.showFooter) return null;
  return (
    <footer className={styles.footer}>
      {state.templateId !== "today-architect" && <Signature state={state} />}
      <div className={styles.contacts}>
        {state.voicePhone && <p {...postItem(state, "voicePhone")}><Phone aria-label="Call" /> {state.voicePhone}</p>}
        {state.whatsappPhone && <p {...postItem(state, "whatsappPhone")}><MessageCircle aria-label="WhatsApp" /> {state.whatsappPhone}</p>}
        {state.website && <p {...postItem(state, "website")}><Globe aria-label="Website" /> {state.website}</p>}
      </div>
    </footer>
  );
}

function Today({ state, logoUrl }: ArtProps) {
  return (
    <div className={`${styles.scene} ${styles.today}`}>
      <Photo state={state} position="49% top" side="center" />
      <div className={styles.todayHeading}>
        <Header state={state} logoUrl={logoUrl} />
        <Title state={state} />
      </div>
      <div className={styles.todayCopy}>
        {state.showFooter && <Signature state={state} />}
        <Focal state={state} />
        <Schedule state={state} />
      </div>
      <div className={styles.todayJoin}>
        <Highlight state={state} />
        <Platforms state={state} />
      </div>
    </div>
  );
}

function Countdown({ state, logoUrl }: ArtProps) {
  return (
    <div className={`${styles.scene} ${styles.countdown}`}>
      <Photo state={state} position="76% top" />
      <div className={styles.countdownCopy}>
        <div>
          <Header state={state} logoUrl={logoUrl} />
          <Title state={state} />
        </div>
        <Focal state={state} />
        <div className={styles.details}>
          <Highlight state={state} />
          <Schedule state={state} />
          <Platforms state={state} />
        </div>
      </div>
    </div>
  );
}

function Tomorrow({ state, logoUrl }: ArtProps) {
  return (
    <div className={`${styles.scene} ${styles.tomorrow}`}>
      <Photo state={state} position="48% center" side="left" />
      <div className={styles.tomorrowCopy}>
        <div>
          <Header state={state} logoUrl={logoUrl} />
          {state.subhead && <p {...postItem(state, "subhead")} className={styles.subhead}>{state.subhead}</p>}
        </div>
        <div>
          {state.topic && <p {...postItem(state, "topic")} className={styles.topic}>{state.topic}</p>}
          <Focal state={state} />
        </div>
        <div className={styles.details}>
          <Schedule state={state} />
          <Platforms state={state} />
          <Highlight state={state} />
        </div>
      </div>
    </div>
  );
}

function Timetable({ state, logoUrl }: ArtProps) {
  const rows = state.timetableRows.filter((row) => row.center || row.hall || row.time);
  return (
    <div className={styles.timetable}>
      <div className={styles.timetableHeading}>
        <Photo state={state} position="80% top" />
        <div className={styles.timetableHeadingCopy}>
          <Header state={state} logoUrl={logoUrl} />
          <Focal state={state} />
          <Title state={state} />
          <Schedule state={state} />
        </div>
      </div>
      {rows.length > 0 && (
        <div {...postItem(state, "timetable")} className={styles.timetableMain}>
          <div className={styles.tableLabels} aria-hidden="true" lang="si">
            <span>නගරය</span><span>ආයතනය</span><span>දිනය සහ වේලාව</span>
          </div>
          <dl className={styles.table} style={{ "--row-count": Math.max(5, rows.length) } as React.CSSProperties}>
            {rows.map((row, index) => (
              <div className={styles.tableRow} key={index}>
                <dt>{row.center}</dt>
                <dd><span>{row.hall}</span><strong>{row.time}</strong></dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      <div className={styles.timetableJoin}>
        <Highlight state={state} />
        <Platforms state={state} />
      </div>
    </div>
  );
}

function Launch({ state, logoUrl }: ArtProps) {
  return (
    <div className={`${styles.scene} ${styles.launch}`}>
      <Photo state={state} position="78% 30%" />
      <div className={styles.launchHeading}>
        <Header state={state} logoUrl={logoUrl} />
        <Title state={state} />
      </div>
      <div className={styles.launchInfo}>
        <div className={styles.launchWhen}>
          <Focal state={state} />
          <Schedule state={state} />
        </div>
        <div className={styles.launchJoin}>
          <Highlight state={state} />
          <Platforms state={state} />
        </div>
      </div>
    </div>
  );
}

function Paper({ state, logoUrl }: ArtProps) {
  return (
    <div className={`${styles.scene} ${styles.paper}`}>
      <Photo state={state} position="86% 38%" />
      <div className={styles.paperCopy}>
        <div>
          <Header state={state} logoUrl={logoUrl} />
          <Title state={state} />
        </div>
        <Focal state={state} />
        <div className={styles.details}>
          <Schedule state={state} />
          <Highlight state={state} />
          <Platforms state={state} />
        </div>
      </div>
    </div>
  );
}

function Statement({ state, logoUrl }: ArtProps) {
  return (
    <div className={`${styles.scene} ${styles.statement}`}>
      <Photo state={state} position="80% 25%" />
      <div className={styles.statementHeading}>
        <Header state={state} logoUrl={logoUrl} />
        <Title state={state} />
      </div>
      <div className={styles.statementCopy}>
        <Focal state={state} />
        <div className={styles.statementDetails}>
          <Schedule state={state} />
          <div className={styles.details}>
            <Highlight state={state} />
            <Platforms state={state} />
          </div>
        </div>
      </div>
    </div>
  );
}

function Masthead({ state, logoUrl }: ArtProps) {
  const isCutout = state.photoUrl === "/images/sir-hero-color.webp";
  return (
    <div className={`${styles.scene} ${styles.masthead}`}>
      <Photo state={state} position={isCutout ? "right bottom" : "82% center"} contain={isCutout} />
      <div className={styles.mastheadCopy}>
        <div>
          <Header state={state} logoUrl={logoUrl} />
          <Title state={state} />
        </div>
        <div className={styles.details}>
          <Focal state={state} />
          <Schedule state={state} />
          <Highlight state={state} />
          <Platforms state={state} />
        </div>
      </div>
    </div>
  );
}

function Revision({ state, logoUrl }: ArtProps) {
  return (
    <div className={`${styles.scene} ${styles.revision}`}>
      <Photo state={state} position="25% 26%" side="left" />
      <div className={styles.revisionHeading}>
        <Header state={state} logoUrl={logoUrl} />
        <Title state={state} />
      </div>
      <div className={styles.revisionInfo}>
        <Focal state={state} />
        <div className={styles.details}>
          <Schedule state={state} />
          <Highlight state={state} />
          <Platforms state={state} />
        </div>
      </div>
    </div>
  );
}

function LiveClass({ state, logoUrl }: ArtProps) {
  return (
    <div className={`${styles.scene} ${styles.liveClass}`}>
      <Photo state={state} position="79% top" />
      <div className={styles.liveCopy}>
        <div>
          <Header state={state} logoUrl={logoUrl} />
          <Title state={state} />
        </div>
        <div className={styles.liveWhen}>
          <Focal state={state} />
          <Schedule state={state} />
        </div>
      </div>
      <div className={styles.liveJoin}>
        <Highlight state={state} />
        <Platforms state={state} />
      </div>
    </div>
  );
}

const artwork = {
  "today-architect": Today,
  "countdown-noir": Countdown,
  "tomorrow-editorial": Tomorrow,
  "swiss-timetable": Timetable,
  "royal-series": Launch,
  "slate-paper": Paper,
  "mono-statement": Statement,
  "stone-masthead": Masthead,
  revision: Revision,
  "online-live": LiveClass,
};

export const PostCanvas = React.forwardRef<HTMLDivElement, ArtProps>(
  function PostCanvas({ state, logoUrl }, ref) {
    const { width, height } = ASPECT_DIMENSIONS[state.aspect];
    const Art = artwork[state.templateId];
    return (
      <div
        ref={ref}
        className={styles.canvas}
        data-template={state.templateId}
        data-format={state.aspect}
        style={{
          width,
          height,
          "--headline-scale": state.headlineScale / 100,
          "--photo-dim": state.overlayStrength / 130,
          "--accent": state.accentColor,
        } as React.CSSProperties}
      >
        <Art state={state} logoUrl={logoUrl} />
        <Footer state={state} />
      </div>
    );
  }
);
