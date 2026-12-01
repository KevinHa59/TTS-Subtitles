{
  /* <CustomTabMenu
  items={[
    {
      id: "translate",
      title: "Translate",
      icon: <Languages />,
      tooltip: "Translate Subtitles",
    },
    {
      id: "audio",
      title: "Audio",
      icon: <Volume2 />,
    },
    {
      id: "settings",
      title: "Settings",
      icon: <Settings />,
    },
  ]}
  header={
    <Typography variant="subtitle2">
      Subtitle Tools
    </Typography>
  }
  footer={
    <IconButton>
      <PanelLeftClose />
    </IconButton>
  }
>
  <CustomTabMenu.Panel value="translate">
    <TranslatePanel />
  </CustomTabMenu.Panel>

  <CustomTabMenu.Panel value="audio">
    <AudioPanel />
  </CustomTabMenu.Panel>

  <CustomTabMenu.Panel value="settings">
    <SettingsPanel />
  </CustomTabMenu.Panel>
</CustomTabMenu> */
}

import { useMemo, useState, Children } from "react";
import {
  Box,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Tooltip,
} from "@mui/material";

function Panel({ children }) {
  return children;
}

function CustomTabMenu({
  items = [],
  children,
  iconOnly = false,
  defaultValue,
  menuWidth = 240,
  header,
  footer,
  sx,
  contentSx,
}) {
  const [activeTab, setActiveTab] = useState(defaultValue || items?.[0]?.id);

  const panels = useMemo(() => {
    const map = {};

    Children.forEach(children, (child) => {
      if (!child?.props?.value) {
        return;
      }

      map[child.props.value] = child.props.children;
    });

    return map;
  }, [children]);

  return (
    <Box
      sx={{
        display: "flex",
        height: "100%",
        overflow: "hidden",
        ...sx,
      }}
    >
      {/* Sidebar */}
      <Box
        sx={{
          width: iconOnly ? 50 : menuWidth,
          borderRight: 1,
          borderColor: "divider",
          display: "flex",
          flexDirection: "column",
          flexShrink: 0,
        }}
      >
        {/* Header */}
        {header && (
          <Box
            sx={{
              //   p: 1,
              borderBottom: 1,
              borderColor: "divider",
            }}
          >
            {header}
          </Box>
        )}

        {/* Tabs */}
        <List
          disablePadding
          sx={{
            flex: 1,
            overflowY: "auto",
          }}
        >
          {items.map((item) => {
            const selected = activeTab === item.id;

            return (
              <Tooltip
                key={item.id}
                title={item.tooltip || item.title}
                placement="right"
                arrow
              >
                <ListItemButton
                  selected={selected}
                  onClick={() => setActiveTab(item.id)}
                  sx={{
                    // mb: 0.5,
                    minHeight: 44,
                    // borderRadius: 2,

                    justifyContent: iconOnly ? "center" : "flex-start",

                    "&.Mui-selected": {
                      bgcolor: "action.selected",
                    },
                  }}
                >
                  <ListItemIcon
                    sx={{
                      minWidth: iconOnly ? 0 : 40,
                      justifyContent: "center",
                    }}
                  >
                    {item.icon}
                  </ListItemIcon>

                  {!iconOnly && (
                    <ListItemText
                      primary={item.title}
                      primaryTypographyProps={{
                        noWrap: true,
                      }}
                    />
                  )}
                </ListItemButton>
              </Tooltip>
            );
          })}
        </List>

        {/* Footer */}
        {footer && (
          <Box
            sx={{
              p: 1,
              borderTop: 1,
              borderColor: "divider",
            }}
          >
            {footer}
          </Box>
        )}
      </Box>

      {/* Content */}
      <Box
        sx={{
          flex: 1,
          minWidth: 0,
          overflow: "auto",
          //   p: 2,
          ...contentSx,
        }}
      >
        {panels[activeTab]}
      </Box>
    </Box>
  );
}

CustomTabMenu.Panel = Panel;

export default CustomTabMenu;
