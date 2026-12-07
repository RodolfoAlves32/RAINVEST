# RA Invest — checklist de progresso

## Concluído
- [x] Arquitetura e modelo de dados (PostgreSQL, valores em centavos) — `db/migrations/001_init.sql`
- [x] Utilitários de dinheiro e datas (BRL, DD/MM/AAAA, America/Sao_Paulo) — `src/lib/money.ts`, `src/lib/dates.ts`
- [x] Regras financeiras puras — `src/lib/finance/*` (cartões/faturas/parcelas/estornos/antecipação, dívidas Price/SAC, recorrências, investimentos por custo médio, saldos, patrimônio, orçamentos, pendências, calendário, projeção com cenários, inteligência, notificações, simuladores)
- [x] Importação CSV/OFX, duplicidades e categorização automática — `src/lib/importers.ts`
- [x] Validações Zod compartilhadas — `src/lib/validation/schemas.ts`
- [x] Servidor: banco (pg ou PGlite), migrações, autenticação (scrypt + sessões httpOnly), serviços com transações — `src/lib/server/*`

## Próximas etapas
- [ ] Testes automatizados (Vitest) das regras financeiras e dos serviços
- [ ] Rotas de API (auth, CRUD, ações, dados, backup, anexos, índices BCB)
- [ ] Proteção de rotas (proxy), identidade visual, tema claro/escuro, componentes globais
- [ ] Páginas dos 19 módulos + ação rápida + central de notificações
- [ ] Relatórios com exportação PDF/Excel/CSV
- [ ] PWA (manifest, service worker, ícones)
- [ ] Build, testes, correções e README
