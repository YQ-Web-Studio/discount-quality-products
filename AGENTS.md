<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

<!-- BEGIN:performance-rules — DO NOT REMOVE OR OVERRIDE -->
# ⚠️ CRITICAL PERFORMANCE RULES — READ BEFORE TOUCHING ANY PAGE FILE

## 1. `generateStaticParams` in `/products/[slug]/page.tsx` MUST NOT return `[]`

The function MUST fetch and return the homepage featured + new arrivals product slugs.
Returning `[]` means ZERO product pages are pre-rendered — every PDP becomes a slow SSR
request hitting the Bluehost/WordPress server (~2-3s per page load). This is UNACCEPTABLE.

✅ CORRECT — keeps homepage PDPs instant (served from Vercel edge CDN):
```ts
export async function generateStaticParams() {
  try {
    const [featuredProducts, newArrivals] = await Promise.allSettled([
      getSmartFeaturedProducts(),
      getLatestProducts(6),
    ]);
    const slugSet = new Set<string>();
    if (featuredProducts.status === 'fulfilled') featuredProducts.value.forEach(p => slugSet.add(p.slug));
    if (newArrivals.status === 'fulfilled') newArrivals.value.forEach(p => slugSet.add(p.slug));
    return Array.from(slugSet).map(slug => ({ slug }));
  } catch {
    return [];
  }
}
```

❌ WRONG — makes every PDP slow. NEVER do this:
```ts
export async function generateStaticParams() {
  return []; // ← THIS DESTROYS PERFORMANCE. DO NOT DO THIS.
}
```

The reason: pre-rendering ALL 13,000+ products would make builds take hours.
We only pre-render the ~12 products on the homepage. All others use ISR (on-demand + cached).

## 2. Category/shop pages CANNOT be pre-rendered — this is a Next.js architectural constraint

`/categories/[slug]/page.tsx` and `/shop/page.tsx` are `ƒ Dynamic` and MUST stay that way.
This is NOT a bug. It is a hard Next.js constraint:

> In Next.js App Router, if ANY server component in a route reads `searchParams`,
> the ENTIRE route is marked dynamic (never pre-rendered), regardless of
> `generateStaticParams`.

Both pages handle filtering, pagination, and sorting via searchParams → always dynamic.
Do NOT attempt to "fix" this by removing searchParams handling — that breaks filtering.

What IS already optimised for these pages:
- `loading.tsx` skeleton streams to the browser IMMEDIATELY (instant visual feedback)
- Category slug → WooCommerce ID resolution uses `navigationCategories` (instant, no API call)
- `/shop` with no category filter: products fetch IMMEDIATELY without waiting for categories
- Only 1 WooCommerce API call per page load (not 2–6 as before)

## 3. `generateStaticParams` in `/categories/[slug]/page.tsx` MUST use `navigationCategories`

❌ WRONG — calls WooCommerce API at build time, times out on slow Bluehost server:
```ts
export async function generateStaticParams() {
  const cats = await getCategories(); // WooCommerce API — TIMES OUT during build!
  return cats.map(c => ({ slug: c.slug }));
}
```

✅ CORRECT — instant, zero API calls, build always succeeds:
```ts
export function generateStaticParams() {
  const slugs: { slug: string }[] = [];
  navigationCategories.forEach(cat => {
    slugs.push({ slug: cat.slug });
    cat.subcategories?.forEach(sub => slugs.push({ slug: sub.slug }));
  });
  return slugs;
}
```

## 4. Shop/category pages: do NOT add a second `fetchAllCandidateProducts` call for filter data

The filter modal reuses the main product response when no attribute filters are active.
Adding a parallel `fetchAllCandidateProducts(filterProductParams)` at all times burns up to
3 extra WooCommerce API calls per page load. The current code handles this correctly.

## 5. `wpFetch` timeout is set to 15 seconds

The Bluehost WordPress backend can be slow. 15s is the safe timeout that prevents
false timeouts from triggering 404/500 errors while remaining acceptable for ISR
first-renders (user only waits once; Vercel CDN caches the result afterward).

Do NOT reduce this below 10s — it causes timeouts that permanently break product pages.

## 6. NEVER call `notFound()` in a `catch` block on product pages

If `getProductBySlug` throws (timeout, network error, 502), the product probably exists
but the backend is temporarily down. Calling `notFound()` in the catch block caches a 404
response on Vercel's CDN for the page's `revalidate` TTL — **permanently breaking** that
product page until the cache expires.

✅ CORRECT — throw the error so Next.js renders a recoverable 500 via `error.tsx`:
```ts
try {
  product = await getProductBySlug(slug);
} catch (error) {
  throw error; // → error.tsx with "Try again" button, NOT cached as 404
}
if (!product) notFound(); // ← Only call notFound() when product genuinely doesn't exist
```

❌ WRONG — caches a 404 for a product that actually exists:
```ts
try {
  product = await getProductBySlug(slug);
} catch (error) {
  notFound(); // ← THIS PERMANENTLY BREAKS PRODUCT PAGES. NEVER DO THIS.
}
```

## 7. ISR writes conservation — do NOT use `revalidateTag("wc-products")` broadly

The `"wc-products"` tag is shared by EVERY cached product data entry. Calling
`revalidateTag("wc-products")` invalidates ALL of them at once, causing thousands
of ISR writes as users revisit those pages. This WILL exceed Vercel's ISR quota.

✅ CORRECT — use per-product tags for targeted invalidation:
```ts
revalidateTag(`product-${slug}`);     // Invalidates 1 product
revalidateTag(`wc-product-${slug}`);  // Invalidates 1 REST cache entry
```

❌ WRONG — nuclear option that burns thousands of ISR writes:
```ts
revalidateTag("wc-products"); // ← INVALIDATES EVERY PRODUCT. DO NOT DO THIS.
```

The `/api/revalidate` endpoint requires explicit tags and will return 400 if called
with no body. This is intentional — it prevents accidental mass invalidation.
<!-- END:performance-rules -->

<!-- BEGIN:engineering-workflow -->
# 🏢 ORGANIZATION ENGINEERING WORKFLOW & HARD GATES

All contributors and AI agents working in this repository must strictly adhere to the company-standard engineering workflow:

## 1. Branching & Commit Conventions
- Work is organized around Jira tickets under the dedicated project key (`DQP`, `MA`, or `FMMS`).
- **Never commit directly to `main`**. All work begins on an isolated branch.
- **Branch Naming Standard:** `<type>/<TICKET-KEY>-<short-description>`
  - Types: `feat`, `fix`, `test`, `refactor`, `perf`, `docs`, `chore`, `ci`, `spike`, `hotfix`
  - Ticket Key: Must be uppercase (e.g., `DQP-12`, `MA-5`, `FMMS-3`)
  - Description: 2–5 lowercase words in kebab-case (e.g., `vat-exempt-shipping`)
  - Valid Examples: `feat/DQP-12-apple-pay`, `fix/MA-18-prayer-offset`, `docs/DQP-1-engineering-workflow`
  - Anti-patterns to reject: `yusuf/fix-vat` ❌ (personal prefixes), `DQP-12` ❌ (missing type/slug), `feature/new-cart` ❌ (`feature` instead of `feat`), `feat/dqp-12-vat` ❌ (lowercase key).
- **Branch Lifecycle & Deletion:** Branches are short-lived and dedicated to a single ticket. Once a PR is squash-merged into `main`, GitHub automatically deletes the remote branch. The agent/developer switches to `main`, pulls with pruning (`git pull --prune`), and deletes the local branch (`git branch -d <branch>`).
- **Commit Messages:** Must begin with `[PROJECT]` and follow conventional commits:
  `[DQP] type(scope): description (DQP-n)`
- **Pull Request Titles:** Must match the commit format:
  `[DQP] type(scope): description (DQP-n)`

## 2. Mandatory Human Confirmation Gates (Hard-Gates)
Agents must **never take autonomous action on external platforms (Jira, GitHub, Bluehost) without explicit user confirmation**. Always display the payload and wait for approval:
1. **Gate 1 (Jira):** Present draft ticket summary, description, criteria, and Fibonacci story points → wait for confirmation. All new tickets are created in **`Backlog`** with the correct issue type (Story / Bug / Task / Spike) and the Jira native Story Points field always set. Agents must **NEVER** transition a ticket into `Ready for Development` unless the owner explicitly instructs to do so.
2. **Gate 2 (Branch):** Present branch name and Jira status transition → wait for confirmation.
3. **Gate 3 (PR):** Present PR title, description, test evidence, and diff overview → wait for confirmation before opening PR.
4. **Gate 4 (Review):** Present review comments and suggested verdict → wait for confirmation before submitting review.
5. **Gate 5 (Merge):** Confirm all CI checks are green and present squash-merge summary → wait for confirmation before merging.
6. **Gate 6 (WordPress Deploy):** Present PHP snippet/migration diff → wait for owner approval before touching production.

## 3. Testing & TDD Standard
- All business logic, bug fixes, and features must follow Test-Driven Development (TDD).
- Changed-line test coverage must be >= 80%.
- Bug fixes must include a regression test reproducing the issue.
- Never mock production calls against live client WordPress or payment gateways in tests. Use Vitest, MSW, or local `@wordpress/env`.

## 4. Code Quality & Security Standards (Zero CodeRabbit Majors)
To prevent recurring CodeRabbit major findings and security vulnerabilities:
1. **Subprocess & Shell Safety**:
   - **NEVER** use `exec` or `execSync` with template literals or string concatenation.
   - **ALWAYS** use `execFileSync` or `spawnSync` with an explicit string array of arguments (`[binary, ...argArray]`). Spawning child processes with argument arrays prevents shell injection, respects argument boundaries (spaces/quotes), and protects complex script payloads (e.g., PHP strings).
2. **Resource Scoping & Multi-Tenancy**:
   - All Docker, CLI, cache, and database lookups must explicitly filter and verify ownership by the project key (`discount-products-store`).
   - Never pick `first-match` on generic substrings (e.g. `cli-1` or `wordpress`) to prevent cross-contamination across multiple local projects.
3. **Fallback & Error-Recovery Test Parity**:
   - Every defensive `fallback`, degradation, or error-recovery branch must have a dedicated unit test verifying its behavior.
   - Boundary inputs (arguments with spaces, quotes, semicolons, empty values) must be explicitly tested.

## 5. Checkout & Order Lifecycle Architectural Invariants (DQP-16)
To permanently protect paid orders from false cancellations, race conditions, and duplicate creation:
1. **Endpoint Purity (Zero Destructive Side-Effects)**:
   - Checkout preparation endpoints (e.g. `/api/checkout/stripe/create-intent`) MUST NEVER mutate or cancel WooCommerce orders. Their single responsibility is generating payment gateway sessions.
2. **Immutable Paid Order Invariant**:
   - Once an order enters `processing` or `completed` with verified payment, it can NEVER be transitioned to `cancelled` or `failed` via any REST API route. Only manual WP-Admin administrator actions or verified refund webhooks (`refunded`) may alter paid orders.
3. **Frontend Terminal Checkout State**:
   - `CheckoutFlow.tsx` must model payment completion as an immutable terminal state (`COMPLETED`). Basket clearing or subsequent re-renders must NEVER re-invoke payment initialization.
4. **Mandatory Invariant Test Coverage**:
   - Any PR touching checkout, Stripe sync, PayPal capture, or order lifecycle MUST pass the invariant test suite (`src/tests/unit/order-lifecycle-invariants.test.ts`).
<!-- END:engineering-workflow -->



<!-- BEGIN:mandatory-skill-routing -->
# Mandatory Skill Routing (Auto-Activation)

Repository skills live in `.agents/skills/` and load via progressive disclosure. Whenever a task matches any row below, you **MUST** read the matching `SKILL.md` **before** writing code, proposing architecture, or completing verification (skip only for trivial 1-line factual Q&A):

| Task / Context | Required Skill(s) to Read First |
| :--- | :--- |
| Any non-trivial code edit, feature, or refactor | `karpathy-guidelines` |
| Web UI design, redesign, polish, UX, or accessibility review | `web-design-guidelines`, `impeccable` |
| Browser testing, E2E verification, Playwright scripts, or visual PR evidence | `playwright-cli` |
| Auth, payments, webhooks, API routes, CI workflows, secrets, or security reviews | `security-audit` |
| Creating any Pull Request | `automated-pr-creator` |

**Enforcement:** State briefly which skill(s) you loaded when starting work, and follow their checklists without skipping steps.
<!-- END:mandatory-skill-routing -->
