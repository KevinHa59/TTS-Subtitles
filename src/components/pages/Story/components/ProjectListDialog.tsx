import {
  Alert,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Tooltip,
  Typography,
} from "@mui/material";
import { RefreshCw, X } from "lucide-react";
import { useStoryEditorContext } from "./StoryEditorContext";

export default function ProjectListDialog() {
  const {
    projects,
    projectListOpen,
    setProjectListOpen,
    isLoadingProjects,
    loadingProjectId,
    deletingProjectId,
    error,
    loadProjects,
    openProject,
    deleteProject,
  } = useStoryEditorContext();

  return (
    <Dialog
      open={projectListOpen}
      onClose={() => setProjectListOpen(false)}
      fullWidth
      maxWidth="sm"
    >
      <DialogTitle>Chọn dự án</DialogTitle>
      <DialogContent dividers sx={{ p: 0 }}>
        {error && (
          <Alert
            severity="error"
            action={
              <Tooltip title="Tải lại danh sách">
                <IconButton
                  aria-label="Tải lại danh sách dự án"
                  color="inherit"
                  size="small"
                  onClick={() => void loadProjects()}
                >
                  <RefreshCw size={16} aria-hidden="true" />
                </IconButton>
              </Tooltip>
            }
          >
            {error}
          </Alert>
        )}
        {isLoadingProjects ? (
          <CircularProgress size={24} sx={{ display: "block", m: 3 }} />
        ) : projects.length === 0 ? (
          <Typography color="text.secondary" sx={{ p: 3 }}>
            Chưa có dự án nào.
          </Typography>
        ) : (
          <List disablePadding>
            {projects.map((project) => (
              <ListItem
                key={project.id}
                disablePadding
                secondaryAction={
                  <Tooltip title="Xóa dự án">
                    <span>
                      <IconButton
                        edge="end"
                        aria-label={`Xóa dự án ${project.title}`}
                        disabled={deletingProjectId === project.id}
                        onClick={() => void deleteProject(project.id)}
                      >
                        {deletingProjectId === project.id ? (
                          <CircularProgress size={18} />
                        ) : (
                          <X size={18} />
                        )}
                      </IconButton>
                    </span>
                  </Tooltip>
                }
              >
                <ListItemButton
                  onClick={() => void openProject(project.id)}
                  disabled={
                    loadingProjectId !== null ||
                    deletingProjectId === project.id
                  }
                >
                  <ListItemText primary={project.title} />
                  {loadingProjectId === project.id && (
                    <CircularProgress size={18} />
                  )}
                </ListItemButton>
              </ListItem>
            ))}
          </List>
        )}
      </DialogContent>
    </Dialog>
  );
}
