import {
  Button,
  ButtonGroup,
  ClickAwayListener,
  Grow,
  ListItemIcon,
  ListItemText,
  MenuItem,
  MenuList,
  Paper,
  Popper,
} from "@mui/material";
import { ChevronDown } from "lucide-react";
import { Children, cloneElement, isValidElement, useState } from "react";

function ButtonMultiItem({ children, icon, onClick, disabled }) {
  return (
    <MenuItem disabled={disabled} onClick={onClick}>
      {icon && <ListItemIcon>{icon}</ListItemIcon>}

      <ListItemText>{children}</ListItemText>
    </MenuItem>
  );
}

function ButtonMulti({ label, startIcon, onClick, children, ...buttonProps }) {
  const [open, setOpen] = useState(false);
  const [anchorEl, setAnchorEl] = useState(null);

  const handleToggle = (event) => {
    setAnchorEl(event.currentTarget);
    setOpen((prev) => !prev);
  };

  const handleClose = () => {
    setOpen(false);
  };

  return (
    <>
      <ButtonGroup
        variant={buttonProps.variant ?? "contained"}
        size={buttonProps.size}
      >
        <Button {...buttonProps} startIcon={startIcon} onClick={onClick}>
          {label}
        </Button>

        <Button
          size={buttonProps.size}
          color={buttonProps.color}
          onClick={handleToggle}
          sx={{
            p: 0.5,
          }}
        >
          <ChevronDown size={12} />
        </Button>
      </ButtonGroup>

      <Popper
        open={open}
        anchorEl={anchorEl}
        transition
        placement="bottom-end"
        disablePortal
        sx={{
          zIndex: 1300,
        }}
      >
        {({ TransitionProps }) => (
          <Grow {...TransitionProps}>
            <Paper
              elevation={6}
              sx={(theme) => {
                return {
                  mt: 1,
                  minWidth: anchorEl?.offsetWidth ?? 220,
                  background: theme.palette.background.default,
                };
              }}
            >
              <ClickAwayListener onClickAway={handleClose}>
                <MenuList>
                  {Children.map(children, (child) => {
                    if (!isValidElement(child)) {
                      return child;
                    }

                    return cloneElement(child, {
                      onClick: (event) => {
                        child.props.onClick?.(event);

                        handleClose();
                      },
                    });
                  })}
                </MenuList>
              </ClickAwayListener>
            </Paper>
          </Grow>
        )}
      </Popper>
    </>
  );
}

ButtonMulti.Item = ButtonMultiItem;

export default ButtonMulti;
