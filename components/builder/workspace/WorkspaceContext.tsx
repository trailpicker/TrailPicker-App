"use client";
import { createContext, useContext, type Dispatch, type SetStateAction } from "react";
import type { Workspace, WorkspaceTarget, RoutePanel } from "./workspace-navigation";

export const WorkspaceContext = createContext<{
  active: Workspace;
  routePanel: RoutePanel;
  expanded: boolean;
  setExpanded: Dispatch<SetStateAction<boolean>>;
  navigate: (target: WorkspaceTarget) => void;
  infoHost: HTMLDivElement | null;
  setInfoHost: (node: HTMLDivElement | null) => void;
  analysisHost: HTMLDivElement | null;
  setAnalysisHost: (node: HTMLDivElement | null) => void;
} | null>(null);
export const useWorkspace = () => useContext(WorkspaceContext);
