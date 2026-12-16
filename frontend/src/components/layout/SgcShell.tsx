"use client";

import React from "react";
import Link from "next/link";
import {
  Building2,
  CalendarDays,
  CreditCard,
  FileSpreadsheet,
  HeartHandshake,
  Layers,
  Megaphone,
  Shapes,
  Sparkles,
  Users,
} from "lucide-react";

export type SgcTab = "agenda" | "unidades" | "profissionais" | "bases" | "elementos";

interface SgcShellProps {
  children: React.ReactNode;
  activeTab: SgcTab;
  onSelectTab: (tab: SgcTab) => void;
}

export function SgcShell({ children, activeTab, onSelectTab }: SgcShellProps) {
  return (
    <div className="min-h-screen flex bg-[#f4f6fa] text-slate-900">
      {/* Barra Lateral do Sistema SGC */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-[#1e2554] text-white border-r border-indigo-950/50">
        <div className="px-5 py-5 border-b border-white/10">
          <Link href="/marketing/agenda-semanal" className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#3B438D] to-[#238B1E] flex items-center justify-center shadow-md ring-1 ring-white/20">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="text-base font-bold tracking-tight leading-tight">SGC Web</div>
              <div className="text-[11px] text-indigo-200/80">ABBAC • Gestão Integrada</div>
            </div>
          </Link>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-6 overflow-y-auto">
          <div>
            <div className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-emerald-300/90 flex items-center gap-1.5">
              <Megaphone className="w-3.5 h-3.5" />
              Marketing & Artes
            </div>
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => onSelectTab("agenda")}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                  activeTab === "agenda"
                    ? "bg-white text-[#1e2554] shadow-sm"
                    : "text-indigo-100 hover:bg-white/10"
                }`}
              >
                <CalendarDays className="w-4 h-4 shrink-0" />
                Agenda Semanal
              </button>
              <button
                type="button"
                onClick={() => onSelectTab("unidades")}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                  activeTab === "unidades"
                    ? "bg-white text-[#1e2554] shadow-sm"
                    : "text-indigo-100 hover:bg-white/10"
                }`}
              >
                <Building2 className="w-4 h-4 shrink-0" />
                Unidades (Temp)
              </button>
              <button
                type="button"
                onClick={() => onSelectTab("profissionais")}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                  activeTab === "profissionais"
                    ? "bg-white text-[#1e2554] shadow-sm"
                    : "text-indigo-100 hover:bg-white/10"
                }`}
              >
                <Users className="w-4 h-4 shrink-0" />
                Profissionais & Serviços
              </button>
              <button
                type="button"
                onClick={() => onSelectTab("bases")}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                  activeTab === "bases"
                    ? "bg-white text-[#1e2554] shadow-sm"
                    : "text-indigo-100 hover:bg-white/10"
                }`}
              >
                <Layers className="w-4 h-4 shrink-0" />
                Bases de Posts (Estúdio)
              </button>
              <button
                type="button"
                onClick={() => onSelectTab("elementos")}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                  activeTab === "elementos"
                    ? "bg-white text-[#1e2554] shadow-sm"
                    : "text-indigo-100 hover:bg-white/10"
                }`}
              >
                <Shapes className="w-4 h-4 shrink-0" />
                Biblioteca de Elementos
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-white/10">
            <div className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-indigo-300/70">
              Próximos Módulos SGC
            </div>
            <div className="space-y-1 opacity-55 select-none">
              <div className="flex items-center justify-between px-3 py-2 rounded-lg text-xs text-indigo-200">
                <span className="flex items-center gap-2">
                  <HeartHandshake className="w-3.5 h-3.5" />
                  Rede Credenciada
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10">Em breve</span>
              </div>
              <div className="flex items-center justify-between px-3 py-2 rounded-lg text-xs text-indigo-200">
                <span className="flex items-center gap-2">
                  <CreditCard className="w-3.5 h-3.5" />
                  Associados & Carnês
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10">Em breve</span>
              </div>
              <div className="flex items-center justify-between px-3 py-2 rounded-lg text-xs text-indigo-200">
                <span className="flex items-center gap-2">
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Cobrança CNAB 240
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10">Em breve</span>
              </div>
            </div>
          </div>
        </nav>

        <div className="p-4 border-t border-white/10 text-[11px] text-indigo-200/75 leading-relaxed">
          <div className="font-semibold text-white mb-0.5">Banco Temporário Isolado</div>
          Tabelas <code className="text-emerald-300">tmp_marketing_*</code> prontas para trocar pelo cadastro definitivo do SGC sem alterar as artes.
        </div>
      </aside>

      {/* Área Principal */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Barra mobile para trocar de aba */}
        <header className="lg:hidden bg-[#1e2554] text-white px-4 py-3 flex items-center justify-between gap-2 sticky top-0 z-30">
          <div className="flex items-center gap-2 font-bold text-sm">
            <Sparkles className="w-4 h-4 text-emerald-400" />
            SGC • Agenda Médica
          </div>
          <div className="flex items-center gap-1 overflow-x-auto">
            {(
              [
                ["agenda", "Agenda"],
                ["unidades", "Unidades"],
                ["profissionais", "Médicos"],
                ["bases", "Estúdio"],
                ["elementos", "Elementos"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => onSelectTab(key)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                  activeTab === key ? "bg-white text-[#1e2554]" : "text-indigo-100 hover:bg-white/10"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6 max-w-[1680px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
