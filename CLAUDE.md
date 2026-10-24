## Diseño y UI: cómo usar las skills
Stack del proyecto: HTML estático + JavaScript vanilla (sin framework) en `public/`, Tailwind CSS v4 compilado con `@tailwindcss/cli` (`src/input.css` + `src/admin.css`, `src/ficha.css`, `src/carrusel.css` → `public/css/app.css`, con `npm run css`), GSAP 3 para la animación de entrada (`public/vendor/gsap.min.js`), resto de animaciones con CSS y Web Animations API, y servidor Node.js sin dependencias (`server.js`). No agregues frameworks ni librerías que no estén ya en el proyecto (por ejemplo Next.js, React, Framer Motion o Radix) sin preguntarme antes.

Roles principales:
- Crear UI nueva: seguir design-taste-frontend (taste-skill), adaptando sus decisiones al stack de arriba.
- Pulir y criticar UI: impeccable (/audit, /critique, /polish, /typeset).
- Animaciones y transiciones: emil-design-eng. Primero decidir si la animación hace falta; si no aporta, no animar.
- Referencias de Figma: si te doy un enlace de Figma, usar el MCP de figma para leer el diseño antes de programar.

Apoyo (solo revisión, no definen el estilo):
- web-design-guidelines: checklist final de calidad (formularios, foco, estados, responsive).
- accesslint: auditoría WCAG 2.2 antes de entregar.
- playwright: abrir la página, revisar en escritorio y móvil y tomar capturas para comprobar el resultado.
Si una skill de apoyo contradice una principal en estética, manda la principal; en accesibilidad, manda accesslint.

Flujo al terminar cualquier pantalla o componente:
1. Revisarlo con playwright (escritorio y móvil).
2. Pasar web-design-guidelines y accesslint.
3. Corregir lo que encuentren y resumirme los cambios.
