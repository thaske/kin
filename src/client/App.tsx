import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { InboxPage } from "./pages/InboxPage";
import { PeoplePage } from "./pages/PeoplePage";
import { PersonProfilePage } from "./pages/PersonProfilePage";
import { ReviewPage } from "./pages/ReviewPage";
import { TreePage } from "./pages/TreePage";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<TreePage />} />
          <Route path="/tree" element={<TreePage />} />
          <Route path="/people" element={<PeoplePage />} />
          <Route path="/people/:id" element={<PersonProfilePage />} />
          <Route path="/inbox" element={<InboxPage />} />
          <Route path="/review" element={<ReviewPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
