import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./style.css";
import "./arden.css";
import "./app.css";

const root = document.getElementById("root");
if (!root) throw new Error("Kök eleman bulunamadı");
createRoot(root).render(<App />);
