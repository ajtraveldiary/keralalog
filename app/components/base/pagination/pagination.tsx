"use client";

import { useTemplateCopy } from "@/components/foundations/template-copy/template-copy";

import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { Link } from "react-router";
import { RiArrowLeftLine, RiArrowRightLine } from "@remixicon/react";
import { Button, buttonStyles } from "@/components/base/buttons/button";
import { cx } from "@/utils/cx";
import { directionalIconClass } from "@/utils/directional-icon";

/**
 * Pagination — designed to match the Board UI dashboard style (no dedicated
 * Figma frame yet, so it reuses shipped tokens/components):
 *   - Previous / Next use the secondary small `Button` (same as the Recent
 *     hires card pager) with arrow icons.
 *   - Page numbers are 32×32 (radius/lg) cells. Active cell borrows the
 *     secondary-button surface (white + border/button/default + shadow/xs);
 *     inactive cells are ghost with a secondary-hover background on hover.
 *   - Overflow collapses to leading/trailing dots around a sibling window.
 *
 * Below `COMPACT_WIDTH`, a `ResizeObserver` on the nav switches to a compact
 * layout — icon-only Previous/Next and `siblingCount` clamped to 0 — so the
 * row never overflows a narrow container instead of clipping mid-label.
 *
 * Controlled: pass `page`, `totalPages`, and `onChange`.
 *
 * Kerala Log addition: pass `hrefFor` instead of `onChange` and every page,
 * Previous and Next become real links (`?page=` addresses that work without
 * JavaScript and can be shared); an unavailable Previous/Next is shown
 * disabled, not linked.
 */

export interface PaginationProps {
  page: number;
  totalPages: number;
  onChange?: (page: number) => void;
  /** Link mode: the address of a page. */
  hrefFor?: (page: number) => string;
  /** Page numbers shown on each side of the current page. Default 1. */
  siblingCount?: number;
  className?: string;
  /** Visible and accessible navigation labels for the application's locale. */
  previousLabel?: string;
  nextLabel?: string;
  "aria-label"?: string;
}

const DOTS = "dots";

function range(start: number, end: number): number[] {
  return Array.from({ length: end - start + 1 }, (_, i) => start + i);
}

function paginationRange(
  current: number,
  total: number,
  sibling: number,
): (number | typeof DOTS)[] {
  // first + last + current + 2*sibling + 2 dots
  const totalPageNumbers = sibling * 2 + 5;
  if (totalPageNumbers >= total) return range(1, total);

  const leftSibling = Math.max(current - sibling, 1);
  const rightSibling = Math.min(current + sibling, total);
  const showLeftDots = leftSibling > 2;
  const showRightDots = rightSibling < total - 2;

  if (!showLeftDots && showRightDots) {
    return [...range(1, 3 + 2 * sibling), DOTS, total];
  }
  if (showLeftDots && !showRightDots) {
    return [1, DOTS, ...range(total - (2 + 2 * sibling), total)];
  }
  return [1, DOTS, ...range(leftSibling, rightSibling), DOTS, total];
}

// No transition on the cells: animating background/shadow/color makes the
// previously-active number visibly fade out ("flicker") on every page change.
const cell = "flex size-8 shrink-0 items-center justify-center rounded-lg text-body-medium";

/** Below this nav width, Previous/Next drop their labels and siblingCount
 *  clamps to 0 — the full-label, full-sibling layout starts clipping
 *  somewhere around 380–420px depending on totalPages' digit count. */
const COMPACT_WIDTH = 420;

function useIsCompact() {
  const ref = useRef<HTMLElement>(null);
  const [isCompact, setIsCompact] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      setIsCompact(entry.contentRect.width < COMPACT_WIDTH);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return [ref, isCompact] as const;
}

export function Pagination({
  page,
  totalPages,
  onChange,
  hrefFor,
  siblingCount = 1,
  className,
  previousLabel = "Previous",
  nextLabel = "Next",
  "aria-label": ariaLabel = "Pagination",
}: PaginationProps) {
  const localize = useTemplateCopy();
  const [navRef, isCompact] = useIsCompact();
  if (totalPages <= 1) return null;
  const pages = paginationRange(page, totalPages, isCompact ? 0 : siblingCount);

  const go = (target: number) => onChange?.(target);

  return localize((
    <nav
      ref={navRef}
      aria-label={ariaLabel}
      className={cx("flex w-full items-center justify-between gap-2", className)}
    >
      {hrefFor ? (
        <StepLink
          to={page > 1 ? hrefFor(page - 1) : null}
          icon={RiArrowLeftLine}
          label={previousLabel}
          isCompact={isCompact}
        />
      ) : (
        <Button
          variant="secondary"
          size="small"
          iconOnly={isCompact}
          leadingIcon={RiArrowLeftLine}
          aria-label={isCompact ? previousLabel : undefined}
          disabled={page <= 1}
          onClick={() => go(page - 1)}
        >
          {isCompact ? undefined : previousLabel}
        </Button>
      )}

      <ul className="flex min-w-0 items-center gap-0.5">
        {pages.map((item, i) =>
          item === DOTS ? (
            <li
              key={`dots-${i}`}
              aria-hidden
              className={cx(cell, "text-text-tertiary")}
            >
              …
            </li>
          ) : (
            <li key={item}>
              {hrefFor ? (
                <Link
                  to={hrefFor(item)}
                  aria-label={`Page ${item}`}
                  aria-current={item === page ? "page" : undefined}
                  className={pageCellClass(item === page)}
                >
                  {item}
                </Link>
              ) : (
                <button
                  type="button"
                  aria-label={`Go to page ${item}`}
                  aria-current={item === page ? "page" : undefined}
                  onClick={() => go(item)}
                  className={cx("cursor-pointer", pageCellClass(item === page))}
                >
                  {item}
                </button>
              )}
            </li>
          ),
        )}
      </ul>

      {hrefFor ? (
        <StepLink
          to={page < totalPages ? hrefFor(page + 1) : null}
          icon={RiArrowRightLine}
          label={nextLabel}
          isCompact={isCompact}
          trailing
        />
      ) : (
        <Button
          variant="secondary"
          size="small"
          iconOnly={isCompact}
          leadingIcon={isCompact ? RiArrowRightLine : undefined}
          trailingIcon={isCompact ? undefined : RiArrowRightLine}
          aria-label={isCompact ? nextLabel : undefined}
          disabled={page >= totalPages}
          onClick={() => go(page + 1)}
        >
          {isCompact ? undefined : nextLabel}
        </Button>
      )}
    </nav>
  ));
}

function pageCellClass(isCurrent: boolean): string {
  return cx(
    cell,
    "tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-border-focus-ring",
    isCurrent
      ? "border border-border-button-default bg-background-primary-default text-text-primary shadow-xs"
      : "text-text-secondary hover:bg-background-secondary-hover hover:text-text-primary",
  );
}

/** Previous/Next as a link styled like the secondary small button; disabled when there's no page. */
function StepLink({
  to,
  icon: Icon,
  label,
  isCompact,
  trailing = false,
}: {
  to: string | null;
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" | "false" }>;
  label: string;
  isCompact: boolean;
  trailing?: boolean;
}) {
  const className = cx(
    buttonStyles.base,
    buttonStyles.size.small,
    buttonStyles.variant.secondary,
    isCompact && buttonStyles.iconOnlySize.small,
  );
  const icon = <Icon className={cx(buttonStyles.icon.small, directionalIconClass(Icon))} aria-hidden />;
  const content: ReactNode = isCompact ? (
    icon
  ) : (
    <>
      {trailing ? null : icon}
      <span className={buttonStyles.label.small}>{label}</span>
      {trailing ? icon : null}
    </>
  );
  if (!to) {
    return (
      <span role="link" aria-disabled="true" aria-label={isCompact ? label : undefined} className={className}>
        {content}
      </span>
    );
  }
  return (
    <Link to={to} aria-label={isCompact ? label : undefined} className={className}>
      {content}
    </Link>
  );
}
