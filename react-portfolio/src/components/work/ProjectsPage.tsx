import React from 'react';
import Link from 'next/link';
import { GITHUB_URL, PROJECTS, type Project, type ProjectLink } from '@/data/projects';
import { WorkHeader } from './WorkHeader';
import { WorkFooter } from './WorkFooter';
import { CopyCommand } from './CopyCommand';
import styles from './ProjectsPage.module.css';

/**
 * The cutting mat the stickers come off. Each project is a freshly cut piece: a
 * real screenshot (or the command that installs it), with its cut line still
 * marked on the mat underneath.
 */
export function ProjectsPage() {
  return (
    <div className={styles.page} data-scroll-page>
      <WorkHeader current="projects" />
      <main className={styles.mat}>
        <MatAngles />
        <section className={styles.top}>
          <div>
            <h1 className={styles.title}>Projects</h1>
            <p className={styles.lede}>
              Things I&apos;ve built and put out there. Four of them run on this site, so go press the buttons.
            </p>
          </div>
          <a href={GITHUB_URL} target="_blank" rel="noreferrer" className={styles.github}>
            <GitHubMark />
            <span>
              <span className={styles.githubLead}>See my GitHub</span>
              <span className={styles.githubUrl}>github.com/rohanpradyumna</span>
            </span>
          </a>
        </section>
        <div className={styles.pieces}>
          {PROJECTS.map((p, i) => (
            <Piece key={p.id} project={p} first={i === 0} />
          ))}
        </div>
      </main>
      <WorkFooter
        onMat
        next={{ href: '/experience', label: 'Experience', line: 'Looking for the day job?' }}
      />
    </div>
  );
}

function Piece({ project: p, first }: { project: Project; first: boolean }) {
  const open = p.live ?? p.code;
  return (
    <article id={p.id} className={`${styles.piece} ${first ? styles.lead : ''}`} aria-labelledby={`${p.id}-name`}>
      <div className={styles.cut}>
        {'command' in p.print ? (
          <CopyCommand command={p.print.command} name={p.name} />
        ) : (
          // The picture opens the project too; the named link below is the one keyboards get.
          <SmartLink href={open?.href} className={styles.print} tabIndex={-1}>
            {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized webp, like every image on the board */}
            <img src={p.print.image} alt={p.print.alt} width={1200} height={750} loading={first ? 'eager' : 'lazy'} />
          </SmartLink>
        )}
      </div>
      <div className={styles.text}>
        <h2 id={`${p.id}-name`} className={styles.name}>
          {p.name}
        </h2>
        <p className={styles.kind}>{p.kind}</p>
        <p className={styles.description}>{p.description}</p>
        <p className={styles.stack}>{p.stack.join(', ')}</p>
        {(p.live || p.code) && (
          <p className={styles.links}>
            {p.live && <ProjectAnchor link={p.live} name={p.name} className={styles.live} />}
            {p.code && <ProjectAnchor link={p.code} name={p.name} className={styles.code} />}
          </p>
        )}
      </div>
    </article>
  );
}

function ProjectAnchor({ link, name, className }: { link: ProjectLink; name: string; className: string }) {
  return (
    <SmartLink href={link.href} className={className}>
      {link.label}
      <span className="sr-only">: {name}</span>
      {link.href.startsWith('http') && <span aria-hidden="true"> ↗</span>}
    </SmartLink>
  );
}

/** Pages on this site open in place; everything else gets its own tab. */
function SmartLink({
  href,
  ...rest
}: { href?: string } & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) {
  if (!href) return <span className={rest.className}>{rest.children}</span>;
  if (href.startsWith('/')) return <Link href={href} {...rest} />;
  return <a href={href} target="_blank" rel="noreferrer" {...rest} />;
}

/** The 45 and 60 degree guides printed on every cutting mat. */
function MatAngles() {
  return (
    <svg className={styles.angles} viewBox="0 0 900 520" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M900 0L380 520M900 0L600 520M900 0L0 520" />
        <path d="M640 0A260 260 0 0 0 900 260" />
      </g>
    </svg>
  );
}

function GitHubMark() {
  return (
    <svg className={styles.githubMark} viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}
