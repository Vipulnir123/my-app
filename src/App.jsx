import { Routes, Route } from "react-router-dom";
import Home from "./Home";
import AppPage from "./AppPage";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/app" element={<AppPage />} />
    </Routes>
  );
}