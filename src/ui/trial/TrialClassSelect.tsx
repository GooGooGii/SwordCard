import { useState, type ReactNode } from "react";
import type { TrialBuild } from "../../core/trial/run";
import "./trial-class-select.css";

export interface TrialClassProfile {
  name: string;
  title: string;
  description: string;
  hp: number;
  maxHp?: number;
  gold?: number;
  relicName: string;
  relicHint: string;
  relicArt: string;
  cardArts: string[];
  cardNames: string[];
  sprite: string;
  portrait?: string;
  backdrop: string;
}

export interface TrialClassSelectProps {
  build: TrialBuild;
  onSelect: (build: TrialBuild) => void;
  profiles: Record<TrialBuild, TrialClassProfile>;
  controls?: ReactNode;
  backControl?: ReactNode;
  startControl?: ReactNode;
  resume?: ReactNode;
}

const BUILD_ORDER: readonly TrialBuild[] = ["blade", "talisman","mechanist","martial"];

export function TrialClassSelect({
  build,
  onSelect,
  profiles,
  controls,
  backControl,
  startControl,
  resume,
}: TrialClassSelectProps) {
  const active = profiles[build];
  const [loadedPortraits,setLoadedPortraits]=useState<Set<string>>(()=>new Set());
  const portraitReady=!active.portrait||loadedPortraits.has(active.portrait);
  const loaded=(url:string)=>setLoadedPortraits(old=>old.has(url)?old:new Set([...old,url]));
  const previewCards = active.cardArts.slice(0, 3).map((art, index) => ({
    art,
    name: active.cardNames[index] ?? "",
  }));

  return (
    <section
      className="trial-class-select"
      data-build={build}
      data-has-resume={resume ? "true" : undefined}
      aria-label="角色與流派選擇"
    >
      <div className="trial-cs-backdrop" aria-hidden="true">
        <img
          key={build}
          className="trial-cs-backdrop-img"
          src={active.backdrop}
          alt=""
          draggable={false}
        />
        <div className="trial-cs-scrim" />
      </div>

      {resume ? <div className="trial-cs-resume">{resume}</div> : null}

      <div className="trial-cs-main">
        <div className="trial-cs-identity" aria-live="polite">
          <div className="trial-cs-header">
            <div className="trial-cs-heading">
              <h1 className="trial-cs-name">{active.name}</h1>
              <span className="trial-cs-title">{active.title}</span>
            </div>
            <div className="trial-cs-stats">
            <div
              className="trial-cs-hp"
              aria-label={`起始生命 ${active.hp}/${active.maxHp??active.hp}`}
            >
              <svg
                className="trial-cs-hp-icon"
                viewBox="0 0 24 24"
                aria-hidden="true"
                focusable="false"
              >
                <path
                  d="M12 20.4s-7.4-4.7-9.2-9.1C1.4 7.8 3.6 4.5 7 4.5c2 0 3.7 1.1 5 2.8 1.3-1.7 3-2.8 5-2.8 3.4 0 5.6 3.3 4.2 6.8-1.8 4.4-9.2 9.1-9.2 9.1z"
                  fill="currentColor"
                />
              </svg>
              <span className="trial-cs-hp-label">生命</span>
              <strong className="trial-cs-hp-value">
                {active.hp}/{active.maxHp??active.hp}
              </strong>
            </div>
            {active.gold!==undefined?<span className="trial-cs-gold" aria-label={`起始錢 ${active.gold}`}>◈ {active.gold} 文</span>:null}
            </div>
          </div>

          <p className="trial-cs-desc">{active.description}</p>

          <div
            className="trial-cs-relic"
            aria-label={`起始法寶：${active.relicName}`}
          >
            <span className="trial-cs-relic-frame" aria-hidden="true">
              <img
                className="trial-cs-relic-img"
                src={active.relicArt}
                alt=""
                draggable={false}
              />
            </span>
            <div className="trial-cs-relic-body">
              <strong className="trial-cs-relic-name">
                {active.relicName}
              </strong>
              <p className="trial-cs-relic-hint">{active.relicHint}</p>
            </div>
          </div>

          {previewCards.length > 0 ? (
            <div
              className="trial-cs-cards"
              role="list"
              aria-label="專屬牌預覽"
            >
              {previewCards.map((card, index) => (
                <figure
                  key={`${build}-${index}-${card.art}`}
                  className="trial-cs-card"
                  role="listitem"
                >
                  <span className="trial-cs-card-window">
                    <img
                      className="trial-cs-card-art"
                      src={card.art}
                      alt={card.name ? "" : `專屬牌 ${index + 1}`}
                      aria-hidden={card.name ? true : undefined}
                      draggable={false}
                    />
                  </span>
                  {card.name ? (
                    <figcaption className="trial-cs-card-name">
                      {card.name}
                    </figcaption>
                  ) : null}
                </figure>
              ))}
            </div>
          ) : null}
        </div>

        <div className="trial-cs-stage" data-portrait={!!active.portrait||undefined}>
          <div className="trial-cs-stage-aura" aria-hidden="true" />
          <div className="trial-cs-stage-shadow" aria-hidden="true" />
          {active.portrait&&!portraitReady?<img className="trial-cs-sprite trial-cs-sprite-fallback" src={active.sprite} alt="" aria-hidden="true" draggable={false}/>:null}
          <img
            key={build}
            className="trial-cs-sprite" data-portrait-loading={!portraitReady||undefined}
            onLoad={()=>{if(active.portrait)loaded(active.portrait)}}
            src={active.portrait??active.sprite}
            alt={`${active.name}・${active.title}`}
            draggable={false}
          />
        </div>
      </div>

      <footer className="trial-cs-dock" data-original-layout={!!backControl&&!!startControl||undefined}>
        {backControl?<div className="trial-cs-back-control">{backControl}</div>:null}
        <div
          className="trial-cs-roster"
          role="group"
          aria-label="選擇職業"
        >
          {BUILD_ORDER.map((key) => {
            const profile = profiles[key];
            const selected = key === build;
            return (
              <button
                key={key}
                type="button"
                className="trial-cs-portrait"
                data-build={key}
                aria-pressed={selected}
                aria-label={`${profile.name}・${profile.title}`}
                onClick={() => onSelect(key)}
              >
                <span className="trial-cs-portrait-frame" aria-hidden="true">
                  <img
                    className="trial-cs-portrait-img"
                    src={profile.portrait??profile.sprite}
                    onLoad={()=>{if(profile.portrait)loaded(profile.portrait)}}
                    alt=""
                    draggable={false}
                  />
                </span>
                <span className="trial-cs-portrait-name" aria-hidden="true">
                  {profile.name}
                </span>
              </button>
            );
          })}
        </div>

        {startControl?<div className="trial-cs-start-control">{startControl}</div>:null}
        {controls ? <div className="trial-cs-controls">{controls}</div> : null}
      </footer>
    </section>
  );
}
