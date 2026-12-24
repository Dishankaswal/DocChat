# Changelog

## Unreleased

### Changed

- Document selector now aligns its left edge with the composer and
  stays clear of selected-document chips as they wrap, with the
  document list scrolling independently.
- Source viewer width can be dragged smoothly without re-rendering
  the chat or PDF during the drag, is restored after refresh, and
  the PDF re-renders once at fit width after resizing settles.
- Cited excerpt uses a neutral theme-aware surface instead of a
  full yellow background, keeping highlights on the PDF page itself.
- Open PDF action stays on one line with an external-link icon, and
  long filenames truncate instead of pushing the header actions.
- PDF toolbar zoom control is wide enough to read "Fit width", and
  manual page navigation returns the preview to the top.
- App loading and refresh show a stable workspace shell skeleton
  instead of a plain loading screen.

### Added

- Draggable, keyboard-accessible divider between the cited excerpt
  and the PDF preview. The excerpt height is remembered, collapse
  and expand are preserved, and each area scrolls independently.
