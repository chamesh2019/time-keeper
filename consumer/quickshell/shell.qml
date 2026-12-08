import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io

ShellRoot {
    id: root

    property string apiUrl: "https://time-keeper.chames.dev/agenda?limit=3"
    property string tokenPath: (Quickshell.env("HOME") || "") + "/.config/time-keeper/token"
    property string apiToken: Quickshell.env("TIME_KEEPER_TOKEN") || ""
    property var tasks: []
    property string statusText: "Loading..."

    FileView {
        id: tokenFile
        path: root.tokenPath
        watchChanges: true
        onLoaded: {
            var trimmed = text().trim();
            if (trimmed !== "" && trimmed !== "REPLACE_WITH_YOUR_API_TOKEN") {
                root.apiToken = trimmed;
                root.fetchAgenda();
            }
        }
        onFileChanged: reload()
    }

    function fetchAgenda() {
        var xhr = new XMLHttpRequest();
        xhr.onreadystatechange = function() {
            if (xhr.readyState !== XMLHttpRequest.DONE) return;
            if (xhr.status === 200) {
                try {
                    root.tasks = JSON.parse(xhr.responseText);
                    root.statusText = root.tasks.length === 0 ? "No active tasks" : "";
                } catch (e) {
                    root.statusText = "Parse error";
                }
            } else {
                root.statusText = "HTTP " + xhr.status;
            }
        };
        xhr.open("GET", root.apiUrl);
        if (root.apiToken !== "") {
            xhr.setRequestHeader("Authorization", "Bearer " + root.apiToken);
        }
        xhr.send();
    }

    Component.onCompleted: fetchAgenda()

    Timer {
        interval: 5 * 60 * 1000
        running: true
        repeat: true
        onTriggered: root.fetchAgenda()
    }

    PanelWindow {
        id: panel
        anchors {
            top: true
            right: true
        }
        margins {
            top: 16
            right: 16
        }
        implicitWidth: 340
        implicitHeight: contentCol.implicitHeight + 28
        color: "#ee141418"

        ColumnLayout {
            id: contentCol
            anchors.fill: parent
            anchors.margins: 14
            spacing: 10

            RowLayout {
                Layout.fillWidth: true
                Text {
                    text: "Next Up"
                    color: "#f4f4f5"
                    font.pixelSize: 15
                    font.bold: true
                    Layout.fillWidth: true
                }
                Rectangle {
                    width: 26
                    height: 22
                    radius: 4
                    color: refreshMouse.containsMouse ? "#3f3f46" : "#27272a"
                    Text {
                        anchors.centerIn: parent
                        text: "↻"
                        color: "#e4e4e7"
                        font.pixelSize: 13
                    }
                    MouseArea {
                        id: refreshMouse
                        anchors.fill: parent
                        hoverEnabled: true
                        onClicked: root.fetchAgenda()
                    }
                }
            }

            Text {
                visible: root.statusText !== ""
                text: root.statusText
                color: "#a1a1aa"
                font.pixelSize: 12
            }

            Repeater {
                model: root.tasks
                delegate: Rectangle {
                    Layout.fillWidth: true
                    implicitHeight: itemCol.implicitHeight + 16
                    radius: 6
                    color: "#222228"
                    border.color: modelData.days_left <= 1 ? "#ef4444" : "#3f3f46"
                    border.width: 1

                    ColumnLayout {
                        id: itemCol
                        anchors.fill: parent
                        anchors.margins: 8
                        spacing: 4

                        RowLayout {
                            Layout.fillWidth: true
                            Text {
                                text: modelData.title
                                color: "#fafafa"
                                font.pixelSize: 13
                                font.bold: true
                                elide: Text.ElideRight
                                Layout.fillWidth: true
                            }
                            Text {
                                text: modelData.days_left + "d"
                                color: modelData.days_left <= 1 ? "#f87171" : "#a1a1aa"
                                font.pixelSize: 12
                                font.bold: true
                            }
                        }

                        Text {
                            visible: !!modelData.first_step
                            text: "Start: " + (modelData.first_step || "")
                            color: "#d4d4d8"
                            font.pixelSize: 11
                            wrapMode: Text.WordWrap
                            Layout.fillWidth: true
                        }
                    }
                }
            }
        }
    }
}
