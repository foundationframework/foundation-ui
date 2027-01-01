// Icons: the node's mark from the Foundation set, and the few tool glyphs the set does not draw.
import type { ReactElement } from 'react';
import { isIconName } from '../../icons.js';
import { Tooltip } from '../components.js';

const BY_TYPE: Readonly<Record<string, string>> = {
  trigger: 'play',
  action: 'command',
  condition: 'git-branch',
  branch: 'git-branch',
  parallel: 'columns',
  join: 'layers',
  loop: 'refresh',
  wait: 'clock',
  approval: 'task',
  mission: 'bot',
  notify: 'bell',
  transform: 'code',
  http: 'link',
  code: 'code',
  subflow: 'layers',
  error_handler: 'alert',
  compensate: 'history',
  reconcile: 'scale',
  end: 'stop',
};

const BY_CATEGORY: Readonly<Record<string, string>> = {
  trigger: 'play',
  action: 'command',
  control: 'git-branch',
  human: 'user',
  data: 'records',
  ai: 'sparkle',
  integration: 'link',
};

/** The icon set's name for a node: the manifest's when the set draws it, else by type, else by category. */
export function nodeIcon(
  type: string,
  manifest: { readonly icon?: string | undefined; readonly category: string } | undefined,
): string {
  if (manifest?.icon !== undefined && isIconName(manifest.icon)) return manifest.icon;
  return BY_TYPE[type] ?? BY_CATEGORY[manifest?.category ?? ''] ?? 'box';
}

const GLYPHS = {
  undo: 'M9 14 4.5 9.5 9 5M5 9.5h9a5.5 5.5 0 0 1 0 11h-3',
  redo: 'm15 14 4.5-4.5L15 5M19 9.5h-9a5.5 5.5 0 0 0 0 11h3',
  arrange: 'M3.5 9.5h6v5h-6zM14.5 3.5h6v5h-6zM14.5 15.5h6v5h-6zM9.5 12h2.5V6h2.5M12 12v6h2.5',
  fit: 'M8.5 4H5a1 1 0 0 0-1 1v3.5M15.5 4H19a1 1 0 0 1 1 1v3.5M8.5 20H5a1 1 0 0 1-1-1v-3.5M15.5 20H19a1 1 0 0 0 1-1v-3.5M9 9h6v6H9z',
  expand: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7',
  shrink: 'M20 4l-7 7M13 5v6h6M4 20l7-7M11 19v-6H5',
  panel: 'M4 5.5h16v13H4zM9.5 5.5v13',
  area: 'M4 8V4h4M12 4h.01M16 4h4v4M20 12h.01M20 16v4h-4M12 20h.01M8 20H4v-4M4 12h.01',
} as const;

export type GlyphName = keyof typeof GLYPHS;

export function Glyph({
  name,
  size = 16,
}: {
  readonly name: GlyphName;
  readonly size?: number;
}): ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={GLYPHS[name]} />
    </svg>
  );
}

/** A square tool button with one of the glyphs, named for assistive technology and in a tooltip. */
export function ToolButton({
  glyph,
  label,
  onClick,
  disabled,
  pressed,
  className,
}: {
  readonly glyph: GlyphName | ReactElement;
  readonly label: string;
  readonly onClick: () => void;
  readonly disabled?: boolean | undefined;
  readonly pressed?: boolean | undefined;
  readonly className?: string | undefined;
}): ReactElement {
  return (
    <Tooltip label={label}>
      <button
        type="button"
        className={className === undefined ? 'ok-fe-tool' : `ok-fe-tool ${className}`}
        aria-label={label}
        aria-pressed={pressed}
        // Disabled but still focusable: undoing the last step must not throw the focus away.
        aria-disabled={disabled === true || undefined}
        onClick={disabled === true ? undefined : onClick}
      >
        {typeof glyph === 'string' ? <Glyph name={glyph} /> : glyph}
      </button>
    </Tooltip>
  );
}
