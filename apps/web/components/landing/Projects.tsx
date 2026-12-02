'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Check, GitBranch, ScanSearch, Sparkles, X } from 'lucide-react';

export type NoxesProject = {
  id: string;
  name: string;
  audience: string;
  description: string;
  longDescription: string;
  href: string;
  stage: string;
  highlights: string[];
  metrics: { label: string; value: string }[];
  architecture: string[];
};

const FALLBACK_PROJECTS: NoxesProject[] = [
  {
    id: 'fivem',
    name: 'NOXES for FiveM',
    audience: 'For FiveM server owners and developers',
    description:
      'An AI-assisted workspace for inspecting server resources and proposing Lua/config diffs you review and checkpoint before disk write.',
    longDescription:
      'NOXES for FiveM connects to your server runtime via the desktop companion agent and orchestrator, mapping fxmanifest.lua dependencies and staging scoped patches behind Git checkpoints.',
    href: '/dashboard',
    stage: 'Live',
    highlights: ['Resource-aware context', 'Review diffs before apply', 'Git checkpoints'],
    metrics: [
      { label: 'Safety', value: 'Git checkpointed' },
      { label: 'Workflow', value: 'Human approval' },
      { label: 'Runtime', value: 'Node + Lua' },
    ],
    architecture: ['Fastify Orchestrator', 'WebSocket Agent', 'PostgreSQL Audit Log'],
  },
  {
    id: 'prompt-studio',
    name: 'Prompt Studio · Lyra',
    audience: 'For AI builders and creators',
    description:
      'An AI prompt workbench that structures role, context, constraints, and output format for ChatGPT, Claude, Antigravity, Lovable, and Cursor.',
    longDescription:
      'Prompt Studio turns rough thoughts into clear, target-model prompts with Basic, Detailed, and Grill me interview rounds, plus downloadable Markdown documentation packages for signed-in users.',
    href: '/prompt',
    stage: 'Live · Free to try',
    highlights: ['Basic, Detailed & Grill me', 'Model-aware formatting', 'Markdown ZIP export'],
    metrics: [
      { label: 'Guest Access', value: '5 turns / day' },
      { label: 'History', value: 'Saved when signed in' },
      { label: 'Output', value: 'Prompt + .md specs' },
    ],
    architecture: ['Next.js App Router', 'Lyra Prompt Agent', 'Clerk + PostgreSQL'],
  },
];

export default function Projects() {
  const [selectedProject, setSelectedProject] = useState<NoxesProject | null>(null);
  const [projectsList, setProjectsList] = useState<NoxesProject[]>(FALLBACK_PROJECTS);

  useEffect(() => {
    fetch('/api/projects')
      .then((response) => response.json())
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) {
          setProjectsList(data);
        }
      })
      .catch(() => {
        // Keep fallback live projects if fetch fails.
      });
  }, []);

  useEffect(() => {
    if (!selectedProject) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedProject(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedProject]);

  return (
    <section
      id="projects"
      className="bg-[#0B0C0E] py-16 text-[#F4F1E9] md:py-24"
      aria-labelledby="projects-heading"
    >
      <div className="mx-auto max-w-7xl px-6 md:px-10">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="max-w-xl">
            <h2
              id="projects-heading"
              className="text-3xl font-semibold tracking-[-0.02em] text-[#F4F1E9] md:text-4xl"
            >
              One studio. Many worlds.
            </h2>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-[#9E988E]">
            Explore verified products currently live across the NOXES studio.
          </p>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-2">
          {projectsList.map((project) => (
            <article
              key={project.id}
              className="flex h-full flex-col justify-between rounded-[8px] border border-[#23262B] bg-[#121417] p-6 transition-colors duration-150 hover:border-[#343942] md:p-8"
            >
              <div>
                <div className="flex items-start justify-between gap-4">
                  <img
                    src="/brand/13_Desktop_App_Icon.png"
                    alt=""
                    aria-hidden="true"
                    className="h-8 w-8 rounded-[4px] object-contain"
                  />
                  <span className="rounded-[6px] border border-[#E83708]/40 bg-[#E83708]/10 px-2.5 py-1 font-mono text-xs text-[#E83708]">
                    {project.stage}
                  </span>
                </div>

                <p className="mt-6 text-xs font-medium text-[#9E988E]">{project.audience}</p>
                <h3 className="mt-1.5 text-xl font-semibold tracking-tight text-[#F4F1E9]">
                  {project.name}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#9E988E]">{project.description}</p>

                <ul className="mt-5 grid gap-2.5 border-t border-[#23262B] pt-4 sm:grid-cols-3">
                  {project.highlights.map((highlight, index) => (
                    <li key={highlight} className="flex items-start gap-2 text-xs leading-snug text-[#EAE6DC]">
                      <span className="mt-0.5 shrink-0 text-[#E83708]">
                        {index === 0 ? (
                          <ScanSearch aria-hidden="true" className="h-3.5 w-3.5" />
                        ) : index === 1 ? (
                          <Check aria-hidden="true" className="h-3.5 w-3.5" />
                        ) : (
                          <GitBranch aria-hidden="true" className="h-3.5 w-3.5" />
                        )}
                      </span>
                      <span>{highlight}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6 flex flex-col gap-3 border-t border-[#23262B] pt-4 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  onClick={() => setSelectedProject(project)}
                  className="text-left text-xs font-medium text-[#9E988E] transition-colors duration-150 hover:text-[#F4F1E9]"
                >
                  View architecture &amp; specs
                </button>
                <Link
                  href={project.href}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E83708] hover:underline"
                >
                  Open {project.name} <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      </div>

      {selectedProject && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="project-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedProject(null);
          }}
        >
          <div className="relative w-full max-w-2xl rounded-[8px] border border-[#23262B] bg-[#121417] p-6 text-[#F4F1E9] shadow-[0_2px_8px_rgba(0,0,0,0.4)] md:p-8">
            <button
              type="button"
              onClick={() => setSelectedProject(null)}
              className="absolute right-5 top-5 flex h-9 w-9 items-center justify-center rounded-[6px] text-[#9E988E] transition-colors hover:bg-[#181A1D] hover:text-[#F4F1E9]"
              aria-label="Close project details"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-2 font-mono text-xs text-[#E83708]">
              <Sparkles className="h-4 w-4" />
              <span>{selectedProject.stage}</span>
            </div>
            <h3 id="project-modal-title" className="mt-3 text-2xl font-semibold tracking-tight text-[#F4F1E9]">
              {selectedProject.name}
            </h3>
            <p className="mt-1 text-xs text-[#9E988E]">{selectedProject.audience}</p>
            <p className="mt-4 text-sm leading-relaxed text-[#EAE6DC]">{selectedProject.longDescription}</p>

            <div className="mt-6 grid gap-3 border-y border-[#23262B] py-4 sm:grid-cols-3">
              {selectedProject.metrics.map((metric) => (
                <div key={metric.label} className="rounded-[6px] border border-[#23262B] bg-[#0B0C0E] p-3">
                  <p className="font-mono text-xs text-[#9E988E]">{metric.label}</p>
                  <p className="mt-1 text-sm font-semibold text-[#F4F1E9]">{metric.value}</p>
                </div>
              ))}
            </div>

            <div className="mt-5">
              <p className="text-xs font-medium text-[#F4F1E9]">Architecture Stack</p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {selectedProject.architecture.map((item) => (
                  <span
                    key={item}
                    className="rounded-[6px] border border-[#23262B] bg-[#0B0C0E] px-2.5 py-1 font-mono text-xs text-[#9E988E]"
                  >
                    {item}
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setSelectedProject(null)}
                className="brand-button-secondary"
              >
                Close
              </button>
              <Link href={selectedProject.href} className="brand-button-primary">
                Launch {selectedProject.name} <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
