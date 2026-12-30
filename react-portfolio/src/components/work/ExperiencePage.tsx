import React from 'react';
import { ROLES, type Brief, type Role } from '@/data/experience';
import { WorkHeader } from './WorkHeader';
import { WorkFooter } from './WorkFooter';
import styles from './ExperiencePage.module.css';

const tint = (color: string) => ({ '--co': color }) as React.CSSProperties;

/**
 * Four company badges on their lanyards, then the story behind each one. The
 * badges are the ten-second read (who, what, when); each is a link down to its
 * story, and the strap down the side carries the company's colour with you.
 */
export function ExperiencePage() {
  return (
    <div className={styles.page} data-scroll-page>
      <WorkHeader current="experience" />
      <main>
        <section className={styles.top}>
          <div className={styles.intro}>
            <h1 className={styles.title}>Experience</h1>
            <p className={styles.lede}>
              Four companies, newest first. For each one: the problem, what I owned, the call I made, and what happened.
            </p>
            <a
              href="https://www.linkedin.com/in/rohanpradyumna/"
              target="_blank"
              rel="noreferrer"
              className={styles.linkedin}
            >
              See my LinkedIn
            </a>
          </div>
          <ul className={styles.badges} aria-label="Companies">
            {ROLES.map((r) => (
              <Badge key={r.id} role={r} />
            ))}
          </ul>
        </section>
        {ROLES.map((r) => (
          <Story key={r.id} role={r} />
        ))}
      </main>
      <WorkFooter next={{ href: '/projects', label: 'Projects', line: 'That’s the work. Next, the things I build:' }} />
    </div>
  );
}

function Badge({ role }: { role: Role }) {
  return (
    <li className={styles.hang} style={tint(role.color)}>
      <span className={styles.strap} aria-hidden="true" />
      <Clip />
      <a href={`#${role.id}`} className={styles.badge}>
        <span className={styles.band} aria-hidden="true">
          {role.monogram}
        </span>
        <span className={styles.badgeText}>
          <span className={styles.badgeCompany}>{role.short}</span>
          <span className={styles.badgeRole}>{role.role}</span>
          <span className={styles.badgePeriod}>
            {role.period.split(' · ').map((part, i) => (
              <React.Fragment key={part}>
                {i > 0 && ' · '}
                <span>{part}</span>
              </React.Fragment>
            ))}
          </span>
        </span>
      </a>
    </li>
  );
}

/** The metal swivel hook between a strap and what hangs from it. */
function Clip() {
  return (
    <svg className={styles.clip} viewBox="0 0 28 40" aria-hidden="true">
      <rect x="3" y="1.5" width="22" height="10" rx="3" fill="#d9d3c8" stroke="#2a251f" strokeWidth="2.5" />
      <path
        d="M14 11.5v5M14 16.5c-6 0-8 4-8 9.5s3 11.5 8 11.5 8-4 8-9"
        fill="none"
        stroke="#2a251f"
        strokeWidth="7"
        strokeLinecap="round"
      />
      <path
        d="M14 11.5v5M14 16.5c-6 0-8 4-8 9.5s3 11.5 8 11.5 8-4 8-9"
        fill="none"
        stroke="#d9d3c8"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function Story({ role }: { role: Role }) {
  return (
    <article id={role.id} className={styles.story} style={tint(role.color)} aria-labelledby={`${role.id}-name`}>
      <header className={styles.who}>
        <h2 id={`${role.id}-name`} className={styles.company}>
          {role.company}
        </h2>
        <p className={styles.role}>{role.role}</p>
        <p className={styles.period}>{role.period}</p>
        <p className={styles.skills}>{role.skills.join(', ')}</p>
      </header>
      <div className={styles.told}>
        <h3 className={styles.work}>
          {role.work}
          <span className={styles.tagline}>{role.tagline}</span>
        </h3>
        <BriefBody brief={role.brief} />
        {role.inside && (
          <section id={role.inside.id} className={styles.inside} aria-labelledby={`${role.inside.id}-name`}>
            <h3 id={`${role.inside.id}-name`} className={styles.work}>
              {role.inside.name}
              <span className={styles.tagline}>{role.inside.tagline}</span>
            </h3>
            <p className={styles.insideMeta}>
              {role.inside.role}. {role.inside.skills.join(', ')}
            </p>
            <BriefBody brief={role.inside.brief} />
          </section>
        )}
      </div>
    </article>
  );
}

function BriefBody({ brief }: { brief: Brief }) {
  return (
    <dl className={styles.brief}>
      <div className={styles.half}>
        <dt>The problem</dt>
        <dd>{brief.problem}</dd>
      </div>
      <div className={styles.half}>
        <dt>What I owned</dt>
        <dd>{brief.owned}</dd>
      </div>
      <div className={styles.call}>
        <dt>The call I made</dt>
        <dd>{brief.call}</dd>
      </div>
      <div className={styles.result}>
        <dt>What happened</dt>
        <dd>{brief.result}</dd>
      </div>
    </dl>
  );
}
