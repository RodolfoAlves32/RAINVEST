import {
  LayoutDashboard, ArrowLeftRight, TrendingUp, TrendingDown, ClipboardCheck, CalendarDays, Landmark, CreditCard, Repeat,
  PieChart, LineChart, FileMinus, Target, Building2, Compass, FileBarChart, Calculator, Sparkles, Settings, Bell, Upload,
} from "lucide-react";

export interface NavItem { href: string; label: string; icon: React.ComponentType<{ className?: string }> }
export interface NavGroup { label: string; items: NavItem[] }

export const NAV: NavGroup[] = [
  { label: "", items: [{ href: "/", label: "Visão geral", icon: LayoutDashboard }] },
  {
    label: "Movimentações",
    items: [
      { href: "/transacoes", label: "Transações", icon: ArrowLeftRight },
      { href: "/receitas", label: "Receitas", icon: TrendingUp },
      { href: "/despesas", label: "Despesas", icon: TrendingDown },
      { href: "/pendencias", label: "Pendências", icon: ClipboardCheck },
      { href: "/calendario", label: "Calendário", icon: CalendarDays },
    ],
  },
  {
    label: "Contas e cartões",
    items: [
      { href: "/contas", label: "Contas bancárias", icon: Landmark },
      { href: "/cartoes", label: "Cartões de crédito", icon: CreditCard },
      { href: "/assinaturas", label: "Assinaturas", icon: Repeat },
    ],
  },
  {
    label: "Patrimônio",
    items: [
      { href: "/investimentos", label: "Investimentos", icon: LineChart },
      { href: "/dividas", label: "Dívidas", icon: FileMinus },
      { href: "/patrimonio", label: "Patrimônio", icon: Building2 },
    ],
  },
  {
    label: "Planejamento",
    items: [
      { href: "/orcamentos", label: "Orçamentos", icon: PieChart },
      { href: "/metas", label: "Metas", icon: Target },
      { href: "/planejamento", label: "Planejamento financeiro", icon: Compass },
    ],
  },
  {
    label: "Análises",
    items: [
      { href: "/relatorios", label: "Relatórios", icon: FileBarChart },
      { href: "/simuladores", label: "Simuladores", icon: Calculator },
      { href: "/inteligencia", label: "Inteligência financeira", icon: Sparkles },
    ],
  },
  {
    label: "Sistema",
    items: [
      { href: "/notificacoes", label: "Notificações", icon: Bell },
      { href: "/importacao", label: "Importar e exportar", icon: Upload },
      { href: "/configuracoes", label: "Configurações", icon: Settings },
    ],
  },
];
