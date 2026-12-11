# Vanshavali outline icons

The [SVG folder](svg) contains standalone icons for mockups and other uses. The [path catalog](icons.json) supplies the same drawings to the web and mobile apps. All icons use a 24 by 24 view box, a 1.8-unit stroke, and rounded line caps and joins.

Use the web or mobile icon component for interface controls. Give icon-only controls an accessible label and keep the icon decorative.

~~~tsx
// React web
<Icon name="search" size={18} />

// Expo mobile
<AppIcon name="search" size={18} color="#111a2a" />
~~~

Edit `icons.json` to update a drawing. Run `node packages/icons/export-svg.mjs` from the repository root to regenerate the standalone SVG files.
