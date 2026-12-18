import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { openWorkspacePage, requestClosePage } from "../pageNavigation";
import { PRINT_DESIGN_PAGE } from "./printDesignRoute";

type DesignControls = { close: () => void; tryClose: () => void; setDirty: (dirty: boolean) => void; token: string };
type RenderDesign = (controls: DesignControls) => ReactNode;
type Workspace = { open: (from: string, render: RenderDesign) => string | null; content: ReactNode };
const WorkspaceContext = createContext<Workspace | null>(null);

export function PrintDesignWorkspaceProvider({ openPages, atLimit, token, onCloseTab, onFormDirty, children }: {
  openPages: readonly string[]; atLimit: boolean; token: string; children: ReactNode;
  onCloseTab: (page: string) => void; onFormDirty?: (page: string, dirty: boolean) => void;
}) {
  const [session, setSession] = useState<RenderDesign | null>(null);
  const opened = openPages.includes(PRINT_DESIGN_PAGE);
  useEffect(() => { if (!opened) setSession(null); }, [opened]);
  return <WorkspaceContext.Provider value={{
    open: (from, render) => {
      // A new document must never silently replace an unsaved design in another tab.
      if (opened) return "Baskı Tasarımcısı zaten açık. Yeni tasarım için önce o sekmeyi kapatın.";
      if (atLimit) return "Baskı Tasarımcısını açmak için önce bir çalışma sekmesini kapatın.";
      setSession(() => render);
      openWorkspacePage({ page: PRINT_DESIGN_PAGE, params: {}, from, replace: false });
      return null;
    },
    content: session?.({
      close: () => requestClosePage(PRINT_DESIGN_PAGE),
      tryClose: () => onCloseTab(PRINT_DESIGN_PAGE),
      setDirty: dirty => onFormDirty?.(PRINT_DESIGN_PAGE, dirty),
      token,
    }),
  }}>{children}</WorkspaceContext.Provider>;
}

export const usePrintDesignWorkspace = () => useContext(WorkspaceContext);

export function PrintDesignWorkspacePage() {
  return usePrintDesignWorkspace()?.content ?? <p role="status">Baskı tasarımını belgenin Yazdır menüsünden açın.</p>;
}
