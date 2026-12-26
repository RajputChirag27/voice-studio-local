import React, { useRef, useState } from "react";
import { Trash2, X } from "lucide-react";
import type { ProjectRecord } from "../types";

interface ProjectsModalProps {
  projects: ProjectRecord[];
  activeProjectId: string;
  onClose: () => void;
  onSelectProject: (proj: ProjectRecord) => void;
  onCreateNew: () => void;
  onOpenCopy: (proj: ProjectRecord) => void;
  onImportProject: (file: File) => Promise<void>;
  onExportCurrent: () => void;
  onDeleteProject: (id: string) => void;
}

export const ProjectsModal: React.FC<ProjectsModalProps> = ({
  projects,
  activeProjectId,
  onClose,
  onSelectProject,
  onCreateNew,
  onOpenCopy,
  onImportProject,
  onExportCurrent,
  onDeleteProject,
}) => {
  const [selectedId, setSelectedId] = useState<string>(
    activeProjectId || projects[0]?.id || ""
  );
  const fileRef = useRef<HTMLInputElement | null>(null);

  const selected =
    projects.find((p) => p.id === selectedId) ?? projects[0] ?? null;

  const fmtSaved = (iso: string) => {
    try {
      const d = new Date(iso);
      return d.toLocaleString(undefined, {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
    } catch {
      return iso;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]">
      <div className="flex h-[540px] max-h-[86vh] w-full max-w-[780px] flex-col border border-vs-borderStrong bg-vs-bg shadow-2xl">
        <div className="flex h-10 items-center justify-between border-b border-vs-border bg-vs-panel px-4">
          <span className="text-[13px] font-medium text-vs-text">
            Projects and script recovery
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-vs-textMuted hover:text-vs-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-vs-border bg-vs-panel/40 px-5 py-4">
          <h2 className="text-[17px] font-bold text-vs-text">
            Projects and script recovery
          </h2>
          <p className="mt-1 text-[12px] text-vs-textMuted">
            Projects are saved automatically in SQLite. Open a project directly or duplicate it with Open copy to keep the original unchanged.
          </p>
        </div>

        <div className="flex-1 overflow-hidden p-5">
          <div className="flex h-full flex-col border border-vs-border bg-vs-panel">
            <div className="grid grid-cols-12 border-b border-vs-border bg-vs-panelAlt px-4 py-2 text-[12px] font-medium text-vs-textMuted">
              <div className="col-span-6">Project</div>
              <div className="col-span-3">Last saved</div>
              <div className="col-span-2 text-right">Characters</div>
              <div className="col-span-1" />
            </div>

            <div className="flex-1 overflow-y-auto">
              {projects.map((p) => {
                const isSel = selected?.id === p.id;
                const isOpen = p.id === activeProjectId;
                return (
                  <div
                    key={p.id}
                    onClick={() => setSelectedId(p.id)}
                    onDoubleClick={() => {
                      onSelectProject(p);
                      onClose();
                    }}
                    className={`grid cursor-pointer grid-cols-12 items-center border-b border-vs-border/40 px-4 py-2.5 text-[12.5px] transition ${
                      isSel
                        ? "bg-vs-accentSoft text-vs-text"
                        : "text-vs-text hover:bg-vs-btn/60"
                    }`}
                  >
                    <div className="col-span-6 flex items-center gap-2 truncate pr-2 font-medium">
                      <span className="truncate">{p.title || "Untitled script"}</span>
                      {isOpen && (
                        <span className="bg-vs-accentSoft px-1.5 py-0.5 text-[10px] font-semibold text-vs-accent">
                          Active
                        </span>
                      )}
                    </div>
                    <div className="col-span-3 font-mono text-[11.5px] text-vs-textMuted">
                      {fmtSaved(p.updated_at)}
                    </div>
                    <div className="col-span-2 text-right font-mono text-[12px] text-vs-textMuted">
                      {p.script.length}
                    </div>
                    <div className="col-span-1 flex justify-end">
                      {projects.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteProject(p.id);
                          }}
                          className="p-1 text-vs-textDim hover:text-rose-400"
                          title="Delete project"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept=".json,.txt,.md"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void onImportProject(f);
            e.target.value = "";
          }}
        />

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-vs-border bg-vs-panel px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={onCreateNew} className="vs-btn px-3.5 py-1.5">
              New script
            </button>
            <button
              type="button"
              disabled={!selected}
              onClick={() => {
                if (selected) {
                  onOpenCopy(selected);
                  onClose();
                }
              }}
              className="vs-btn px-3.5 py-1.5"
            >
              Open copy
            </button>
            <button
              type="button"
              disabled={!selected}
              onClick={() => {
                if (selected) {
                  onSelectProject(selected);
                  onClose();
                }
              }}
              className="vs-btn-accent px-3.5 py-1.5"
            >
              Open
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="vs-btn px-3.5 py-1.5"
            >
              Import project
            </button>
            <button
              type="button"
              onClick={onExportCurrent}
              className="vs-btn px-3.5 py-1.5"
            >
              Export current project
            </button>
          </div>
          <button type="button" onClick={onClose} className="vs-btn px-5 py-1.5">
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
