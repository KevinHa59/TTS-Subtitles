import { useState } from "react";
import { Box, Button, Dialog, IconButton, Paper } from "@mui/material";
import { X } from "lucide-react";

export default function ButtonPopup({
  label = "Button",
  children,
  paperSx,
  dialogProps,
  showCloseButton = true,
  ...buttonProps
}) {
  const [isOpen, setIsOpen] = useState(false);

  const open = () => setIsOpen(true);

  const close = () => setIsOpen(false);

  return (
    <>
      <Button
        {...buttonProps}
        onClick={(e) => {
          buttonProps.onClick?.(e);
          open();
        }}
      >
        {label}
      </Button>

      <Dialog
        open={isOpen}
        onClose={close}
        maxWidth={false}
        PaperProps={{
          sx: {
            background: "transparent",
            boxShadow: "none",
            overflow: "visible",
          },
        }}
        slotProps={{
          backdrop: {
            sx: {
              backdropFilter: "blur(8px)",
              //   backgroundColor: "rgba(0,0,0,0.25)",
            },
          },
        }}
        {...dialogProps}
      >
        <Paper
          sx={{
            position: "relative",
            minWidth: 400,
            maxWidth: "90vw",
            maxHeight: "90vh",
            overflow: "auto",
            p: 3,
            // borderRadius: 3,
            ...paperSx,
          }}
        >
          {showCloseButton && (
            <IconButton
              size="small"
              onClick={close}
              sx={{
                position: "absolute",
                top: 8,
                right: 8,
              }}
            >
              <X size={18} />
            </IconButton>
          )}

          <Box>
            {typeof children === "function"
              ? children({
                  close,
                  open,
                  isOpen,
                })
              : children}
          </Box>
        </Paper>
      </Dialog>
    </>
  );
}
