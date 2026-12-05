import { createRoot } from "react-dom/client";
import AppRouter from "./AppRouter.jsx";
import { ThemeProvider as AppThemeProvider } from "./context/ThemeContext";
import "./index.css";

import theme from "./theme";
import { ThemeProvider } from "@mui/material";

createRoot(document.getElementById("root")!).render(
  <AppThemeProvider>
    <ThemeProvider theme={theme}>
      <AppRouter />
    </ThemeProvider>
  </AppThemeProvider>,
);
