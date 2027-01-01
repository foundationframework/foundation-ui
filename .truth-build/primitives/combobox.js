'use client';
// @ottili/foundation-ui — internal module `./primitives/combobox` (re-exported via `./primitives`)
//
// The Combobox primitive.
//
// Ported from the v1 letter `Combobox.tsx` under
//   ottili-platform/packages/foundation/ui/src/primitives/  (SoT §47.2)
//
// The open/close/filter/active-descendant contract was moved into the behaviour module. v1 kept
// all of it inside the component as `useState`/`useEffect`; this port is presentational only and
// hands every keystroke to `./behaviour`'s global `attach()` via a `data-ottili-behaviour`
// hook, exactly as the roving radio/tree/tabs contracts work (ADR-0021). The component renders
// the ARIA 1.2 combobox pattern — `role="combobox"` with `aria-expanded`/`aria-controls`/
// `aria-autocomplete`, a `role="listbox"`, `role="option"` children — and the full option set,
// and the behaviour module shows/hides and moves the highlight by editing the DOM.
//
import { createElement } from 'react';
import { classNames as cx } from '../classnames.js';
import { useUi } from '../theme.js';
/**
 * A filterable single-select.
 *
 * The editable input keeps focus and `aria-activedescendant` names the highlighted option, so
 * arrow keys move the highlight without focus ever leaving the text field. Highlight, open/close
 * and filtering are runtime behaviour (see `./behaviour`) — the markup and option list are all
 * this component contributes.
 */
export function Combobox(props) {
    const { translate } = useUi();
    const listId = `${props.id}-list`;
    const label = props.label ?? (props.labelKey === undefined ? undefined : translate(props.labelKey));
    const placeholder = props.placeholderKey === undefined ? undefined : translate(props.placeholderKey);
    const empty = props.emptyLabelKey === undefined ? undefined : translate(props.emptyLabelKey);
    return createElement('div', {
        className: 'ottili-combobox',
        'data-ottili-behaviour': 'combobox',
        'data-ottili-controls': listId,
    }, createElement('label', {
        htmlFor: props.id,
        className: props.labelHidden === true ? 'ottili-visually-hidden' : 'ottili-combobox__label',
    }, label), createElement('div', { className: 'ottili-combobox__control' }, createElement('input', {
        id: props.id,
        type: 'text',
        role: 'combobox',
        className: 'ottili-input ottili-combobox__input',
        'aria-expanded': 'false',
        'aria-controls': listId,
        'aria-autocomplete': 'list',
        autoComplete: 'off',
        disabled: props.disabled === true,
        placeholder,
        defaultValue: props.defaultValue,
    }), createElement('span', {
        className: 'ottili-combobox__chevron',
        'aria-hidden': 'true',
    })), createElement('ul', {
        role: 'listbox',
        id: listId,
        className: 'ottili-combobox__list',
        'aria-label': label,
        hidden: true,
    }, ...props.options.map((option) => {
        const optionId = `${props.id}-option-${option.value}`;
        const optionLabel = option.label ?? (option.labelKey === undefined ? '' : translate(option.labelKey));
        return createElement('li', {
            key: option.value,
            id: optionId,
            role: 'option',
            className: cx('ottili-combobox__option', option.disabled === true && 'is-disabled'),
            'aria-selected': props.defaultValue === option.value ? 'true' : 'false',
            'aria-disabled': option.disabled === true ? 'true' : undefined,
            'data-ottili-option-value': option.value,
            'data-ottili-option-label': optionLabel,
            'data-ottili-option-disabled': option.disabled === true ? 'true' : undefined,
        }, createElement('span', { className: 'ottili-combobox__option-label' }, optionLabel), option.description === undefined
            ? null
            : createElement('span', { className: 'ottili-combobox__option-description' }, option.description));
    }), empty === undefined
        ? null
        : createElement('li', {
            className: 'ottili-combobox__empty',
            'aria-hidden': 'true',
        }, empty)));
}
