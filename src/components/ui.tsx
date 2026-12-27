/*
 * Shared UI primitives for DocChat.
 *
 * Small reusable building blocks in the spirit of established
 * open-source component libraries (AnythingLLM, shadcn/ui): one Button
 * and one Chip used everywhere instead of hand-rolled <button> markup
 * per screen. Visual styling stays with the existing component classes
 * passed through `className`; these primitives only guarantee shared
 * behaviour (type, disabled state, focus ring via design-system.css).
 */

import type { ButtonHTMLAttributes } from 'react';

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement>;

export function Button({ className = '', type = 'button', ...props }: ButtonProps) {
  return <button type={type} className={`ds-btn ${className}`.trim()} {...props} />;
}

export function Chip({ className = '', type = 'button', ...props }: ButtonProps) {
  return <button type={type} className={`ds-chip ${className}`.trim()} {...props} />;
}
