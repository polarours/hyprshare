#include "cmd_mobile.hpp"

#include <array>
#include <chrono>
#include <csignal>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <thread>
#include <unistd.h>

#include "command_utils.hpp"
#include "output_json.hpp"
#include "output_text.hpp"
#include "hyprshare/mobile/mobile_transfer.hpp"
#include "hyprshare/remote/remote_control.hpp"
#include "hyprshare/util/string.hpp"

namespace hyprshare::cli {

namespace {

std::filesystem::path mobile_state_dir(const CommandContext& ctx) {
  return ctx.paths.state_dir / "mobile";
}

std::filesystem::path mobile_pid_file(const CommandContext& ctx) {
  return mobile_state_dir(ctx) / "daemon.pid";
}

std::filesystem::path mobile_port_file(const CommandContext& ctx) {
  return mobile_state_dir(ctx) / "daemon.port";
}

std::string self_executable_path() {
  std::array<char, 4096> buffer{};
  const ssize_t length = readlink("/proc/self/exe", buffer.data(), buffer.size() - 1);
  if (length <= 0) {
    return "hyprshare";
  }
  return std::string(buffer.data(), static_cast<std::size_t>(length));
}

int read_pid_file(const std::filesystem::path& path) {
  std::ifstream file(path);
  int pid = -1;
  file >> pid;
  return pid;
}

bool process_alive(const int pid) {
  return pid > 0 && kill(pid, 0) == 0;
}

}  // namespace

std::expected<int, std::string> handle_mobile(CommandContext& ctx, std::vector<std::string>& args) {
  if (args.size() < 2) {
    return std::unexpected(std::string("usage: hyprshare mobile <serve|status|stop|send>"));
  }

  // Internal entry point for the detached server started by `serve --detach`.
  // Hidden from --help; the server lives only as long as this process.
  if (args[1] == "_daemon") {
    const auto port_str = take_option(args, "--port");
    const uint16_t port = port_str ? static_cast<uint16_t>(std::stoul(*port_str)) : 28556;

    hyprshare::mobile::MobileTransferServer server(port);
    auto started = server.start();
    if (!started.has_value()) {
      std::cerr << "error: " << started.error() << "\n";
      return 1;
    }
    std::cout << "Mobile transfer server started on port " << port << "\n";
    while (server.is_running()) {
      std::this_thread::sleep_for(std::chrono::seconds(1));
    }
    return 0;
  }

  if (args[1] == "serve") {
    const auto port_str = take_option(args, "--port");
    const uint16_t port = port_str ? static_cast<uint16_t>(std::stoul(*port_str)) : 28556;
    const bool foreground = take_flag(args, "--foreground");

    const int existing = read_pid_file(mobile_pid_file(ctx));
    if (!foreground && process_alive(existing)) {
      if (ctx.json) {
        std::cout << "{\"status\":\"already_running\",\"pid\":" << existing << "}\n";
      } else {
        std::cout << "Mobile transfer server is already running (pid " << existing << ")\n";
      }
      return 0;
    }

    if (foreground) {
      hyprshare::mobile::MobileTransferServer server(port);
      auto started = server.start();
      if (!started.has_value()) {
        std::cerr << "error: " << started.error() << "\n";
        return 1;
      }
      if (ctx.json) {
        std::cout << "{\"status\":\"running\",\"port\":" << port << ",\"foreground\":true}\n";
      } else {
        std::cout << "Mobile transfer server started on port " << port << "\n";
        std::cout << "Press Ctrl+C to stop.\n";
      }
      while (server.is_running()) {
        std::this_thread::sleep_for(std::chrono::seconds(1));
      }
      return 0;
    }

    std::error_code error;
    std::filesystem::create_directories(mobile_state_dir(ctx), error);
    std::filesystem::remove(mobile_pid_file(ctx), error);

    const std::string command = util::shell_quote(self_executable_path()) +
                                " mobile _daemon --port " + std::to_string(port);
    auto pid = ctx.runner.spawn_detached_shell(command);
    if (!pid.has_value()) {
      std::cerr << "error: " << pid.error() << "\n";
      return 1;
    }
    {
      std::ofstream pid_file(mobile_pid_file(ctx));
      pid_file << *pid << "\n";
      std::ofstream port_file(mobile_port_file(ctx));
      port_file << port << "\n";
    }

    if (ctx.json) {
      std::cout << "{\"status\":\"started\",\"pid\":" << *pid << ",\"port\":" << port << "}\n";
    } else {
      std::cout << "Mobile transfer server started on port " << port << " (pid " << *pid
                << ")\n";
      std::cout << "Stop it with: hyprshare mobile stop\n";
    }
    return 0;
  }

  if (args[1] == "status") {
    const int pid = read_pid_file(mobile_pid_file(ctx));
    const bool running = process_alive(pid);
    if (!running) {
      std::error_code error;
      std::filesystem::remove(mobile_pid_file(ctx), error);
      std::filesystem::remove(mobile_port_file(ctx), error);
    }
    const int port = read_pid_file(mobile_port_file(ctx));

    if (ctx.json) {
      std::cout << "{\"status\":\"" << (running ? "running" : "not_running") << "\"";
      if (running) {
        std::cout << ",\"pid\":" << pid;
      }
      if (port > 0) {
        std::cout << ",\"port\":" << port;
      }
      std::cout << "}\n";
    } else {
      std::cout << "Mobile transfer: " << (running ? "running" : "not running") << "\n";
      if (running) {
        std::cout << "  pid: " << pid << "\n";
      }
      if (port > 0) {
        std::cout << "  port: " << port << "\n";
      }
    }
    return 0;
  }

  if (args[1] == "stop") {
    const int pid = read_pid_file(mobile_pid_file(ctx));
    const bool was_running = process_alive(pid);
    if (was_running) {
      kill(pid, SIGTERM);
    }
    std::error_code error;
    std::filesystem::remove(mobile_pid_file(ctx), error);
    std::filesystem::remove(mobile_port_file(ctx), error);
    if (ctx.json) {
      std::cout << "{\"status\":\"" << (was_running ? "stopped" : "not_running")
                << "\",\"pid\":" << (was_running ? pid : 0) << "}\n";
    } else {
      std::cout << "Mobile transfer server " << (was_running ? "stopped" : "was not running")
                << "\n";
    }
    return 0;
  }

  if (args[1] == "send") {
    if (args.size() < 4) {
      return std::unexpected(std::string("usage: hyprshare mobile send <device_id> <file_path>"));
    }

    const auto device_id = args[2];
    const auto file_path = args[3];

    if (!std::filesystem::exists(file_path)) {
      return std::unexpected("file not found: " + file_path);
    }

    hyprshare::mobile::MobileTransferServer server;
    auto send_result = server.send_file(device_id, file_path);
    if (!send_result.has_value()) {
      std::cerr << "error: " << send_result.error() << "\n";
      return 1;
    }

    std::cout << "File sent to " << device_id << "\n";
    return 0;
  }

  return std::unexpected("unknown mobile subcommand: " + args[1]);
}

namespace {

std::filesystem::path remote_state_dir(const CommandContext& ctx) {
  return ctx.paths.state_dir / "remote";
}

std::filesystem::path remote_pid_file(const CommandContext& ctx) {
  return remote_state_dir(ctx) / "daemon.pid";
}

std::filesystem::path remote_port_file(const CommandContext& ctx) {
  return remote_state_dir(ctx) / "daemon.port";
}

std::filesystem::path remote_input_log(const CommandContext& ctx) {
  return remote_state_dir(ctx) / "input.log";
}

// Which injection path can actually deliver on this host. A binary on PATH is
// not enough: wtype needs a live Wayland session, and ydotool needs its daemon
// socket — checking only for the binary reported a backend that then silently
// dropped every event.
struct InputBackends {
  std::string keyboard = "none";
  std::string pointer = "none";

  bool can_inject() const { return keyboard != "none" || pointer != "none"; }
};

bool ydotool_daemon_reachable() {
  const char* explicit_socket = std::getenv("YDOTOOL_SOCKET");
  if (explicit_socket != nullptr && explicit_socket[0] != '\0') {
    return std::filesystem::exists(explicit_socket);
  }
  const char* runtime_dir = std::getenv("XDG_RUNTIME_DIR");
  if (runtime_dir == nullptr || runtime_dir[0] == '\0') {
    return false;
  }
  return std::filesystem::exists(std::filesystem::path(runtime_dir) / ".ydotool_socket");
}

InputBackends detect_input_backends(const hyprshare::platform::ProcessRunner& runner) {
  InputBackends backends;
  const bool wayland_session = std::getenv("WAYLAND_DISPLAY") != nullptr;
  const bool has_wtype = runner.command_exists("wtype");
  const bool has_ydotool = runner.command_exists("ydotool") && ydotool_daemon_reachable();

  // wtype drives the compositor's virtual-keyboard protocol directly, so it
  // needs no daemon; prefer it for text. ydotool can move the pointer.
  if (has_wtype && wayland_session) {
    backends.keyboard = "wtype";
  } else if (has_ydotool) {
    backends.keyboard = "ydotool";
  }
  if (has_ydotool) {
    backends.pointer = "ydotool";
  }
  return backends;
}

// Applies one event to the desktop and returns what happened, so the caller can
// record a real outcome instead of assuming success.
std::expected<std::string, std::string> inject_input_event(
  const hyprshare::platform::ProcessRunner& runner,
  const InputBackends& backends,
  const hyprshare::remote::InputEvent& event) {
  const auto run = [&runner](const std::string& command) -> std::expected<void, std::string> {
    const auto result = runner.run_shell(command);
    if (result.exit_code != 0) {
      const auto detail = result.output.empty() ? std::string("backend failed") : result.output;
      return std::unexpected(detail);
    }
    return {};
  };

  if (event.type == hyprshare::remote::InputEventType::Keyboard) {
    if (event.key.empty()) {
      return std::unexpected("keyboard event without a key");
    }
    if (backends.keyboard == "none") {
      return std::unexpected("no keyboard injection backend");
    }
    const std::string quoted = util::shell_quote(event.key);
    // `action = "key"` means the payload is a keysym name (Return, Tab, …);
    // anything else is text to type.
    const std::string command = backends.keyboard == "wtype"
      ? (event.action == "key" ? "wtype -k " + quoted : "wtype " + quoted)
      : "ydotool type " + quoted;
    auto injected = run(command);
    if (!injected.has_value()) {
      return std::unexpected(injected.error());
    }
    return "typed via " + backends.keyboard;
  }

  // Pointer-ish events (touch and gesture) carry coordinates.
  if (backends.pointer == "none") {
    return std::unexpected("no pointer injection backend");
  }
  const std::string move = "ydotool mousemove --absolute -x " + std::to_string(event.x) +
                           " -y " + std::to_string(event.y);
  auto moved = run(move);
  if (!moved.has_value()) {
    return std::unexpected(moved.error());
  }
  if (event.action == "click") {
    auto clicked = run("ydotool click 0xC0");
    if (!clicked.has_value()) {
      return std::unexpected(clicked.error());
    }
    return "moved and clicked via " + backends.pointer;
  }
  return "moved via " + backends.pointer;
}

std::size_t count_input_events(const std::filesystem::path& log) {
  std::ifstream file(log);
  if (!file.is_open()) {
    return 0;
  }
  std::size_t lines = 0;
  std::string line;
  while (std::getline(file, line)) {
    if (!line.empty()) {
      ++lines;
    }
  }
  return lines;
}

}  // namespace

std::expected<int, std::string> handle_remote(CommandContext& ctx, std::vector<std::string>& args) {
  if (args.size() < 2) {
    return std::unexpected(std::string("usage: hyprshare remote <serve|status|stop>"));
  }

  // Internal entry point for the detached process started by `serve`. Hidden
  // from --help; the server only stays up while this process lives.
  if (args[1] == "_daemon") {
    const auto port_str = take_option(args, "--port");
    const uint16_t port = port_str ? static_cast<uint16_t>(std::stoul(*port_str)) : 28557;

    hyprshare::remote::RemoteControlServer server(port);
    auto started = server.start();
    if (!started.has_value()) {
      std::cerr << "error: " << started.error() << "\n";
      return 1;
    }

    // Events are recorded to the state dir and, when a backend is actually
    // usable, applied to the desktop. The log keeps the real outcome so
    // `status` never claims more than happened.
    const auto log_path = remote_input_log(ctx);
    const auto backends = detect_input_backends(ctx.runner);
    const auto& runner = ctx.runner;
    server.set_input_callback([log_path, backends, &runner](
                                const hyprshare::remote::InputEvent& event) {
      const auto outcome = inject_input_event(runner, backends, event);
      std::ofstream log(log_path, std::ios::app);
      if (!log.is_open()) {
        return;
      }
      log << "type=" << static_cast<int>(event.type) << " x=" << event.x
          << " y=" << event.y << " action=" << event.action << " key=" << event.key
          << " injected=" << (outcome.has_value() ? 1 : 0);
      if (outcome.has_value()) {
        log << " result=" << *outcome;
      } else {
        log << " error=" << outcome.error();
      }
      log << "\n";
    });

    while (server.is_running()) {
      std::this_thread::sleep_for(std::chrono::seconds(1));
    }
    return 0;
  }

  if (args[1] == "serve") {
    const int existing = read_pid_file(remote_pid_file(ctx));
    if (process_alive(existing)) {
      if (ctx.json) {
        std::cout << "{\"status\":\"already_running\",\"pid\":" << existing << "}\n";
      } else {
        std::cout << "Remote control is already running (pid " << existing << ")\n";
      }
      return 0;
    }

    const auto port_str = take_option(args, "--port");
    const uint16_t port = port_str ? static_cast<uint16_t>(std::stoul(*port_str)) : 28557;

    std::error_code error;
    std::filesystem::create_directories(remote_state_dir(ctx), error);
    std::filesystem::remove(remote_pid_file(ctx), error);

    const std::string command = util::shell_quote(self_executable_path()) +
                                " remote _daemon --port " + std::to_string(port);
    auto pid = ctx.runner.spawn_detached_shell(command);
    if (!pid.has_value()) {
      std::cerr << "error: " << pid.error() << "\n";
      return 1;
    }

    {
      std::ofstream pid_file(remote_pid_file(ctx));
      pid_file << *pid << "\n";
      std::ofstream port_file(remote_port_file(ctx));
      port_file << port << "\n";
    }

    const auto backends = detect_input_backends(ctx.runner);
    if (ctx.json) {
      std::cout << "{\"status\":\"started\",\"pid\":" << *pid << ",\"port\":" << port
                << ",\"input_backend\":\"" << backends.keyboard << "\""
                << ",\"input_injection\":{\"keyboard\":\"" << backends.keyboard
                << "\",\"pointer\":\"" << backends.pointer << "\"}}\n";
    } else {
      std::cout << "Remote control server started on port " << port << " (pid " << *pid
                << ")\n";
      std::cout << "Input events are recorded to " << remote_input_log(ctx).string() << "\n";
      std::cout << "  keyboard injection: " << backends.keyboard
                << (backends.keyboard == "none" ? " (recorded only)" : "") << "\n";
      std::cout << "  pointer injection: " << backends.pointer
                << (backends.pointer == "none" ? " (recorded only)" : "") << "\n";
      if (!backends.can_inject()) {
        std::cout << "Install wtype (Wayland) or run ydotool's user service to enable "
                     "injection.\n";
      }
    }
    return 0;
  }

  if (args[1] == "stop") {
    const int pid = read_pid_file(remote_pid_file(ctx));
    const bool was_running = process_alive(pid);
    if (was_running) {
      kill(pid, SIGTERM);
    }
    std::error_code error;
    std::filesystem::remove(remote_pid_file(ctx), error);
    std::filesystem::remove(remote_port_file(ctx), error);
    if (ctx.json) {
      std::cout << "{\"status\":\"" << (was_running ? "stopped" : "not_running")
                << "\",\"pid\":" << (was_running ? pid : 0) << "}\n";
    } else {
      std::cout << "Remote control: " << (was_running ? "stopped" : "was not running")
                << "\n";
    }
    return 0;
  }

  if (args[1] == "status") {
    const int pid = read_pid_file(remote_pid_file(ctx));
    const bool running = process_alive(pid);
    if (!running) {
      std::error_code error;
      std::filesystem::remove(remote_pid_file(ctx), error);
      std::filesystem::remove(remote_port_file(ctx), error);
    }

    const int port = read_pid_file(remote_port_file(ctx));
    const auto events = count_input_events(remote_input_log(ctx));
    const auto backends = detect_input_backends(ctx.runner);

    if (ctx.json) {
      std::cout << "{\"status\":\"" << (running ? "running" : "not_running") << "\"";
      if (running) {
        std::cout << ",\"pid\":" << pid;
      }
      if (port > 0) {
        std::cout << ",\"port\":" << port;
      }
      std::cout << ",\"input_events\":" << events;
      // Keep the flat key for the front-ends that already read it, and add the
      // per-capability truth next to it.
      std::cout << ",\"input_backend\":\"" << backends.keyboard << "\"";
      std::cout << ",\"input_injection\":{\"keyboard\":\"" << backends.keyboard
                << "\",\"pointer\":\"" << backends.pointer << "\"}";
      std::cout << "}\n";
    } else {
      std::cout << "Remote control: " << (running ? "running" : "not running") << "\n";
      if (running) {
        std::cout << "  pid: " << pid << "\n";
      }
      if (port > 0) {
        std::cout << "  port: " << port << "\n";
      }
      std::cout << "  input events recorded: " << events << "\n";
      std::cout << "  keyboard injection: " << backends.keyboard
                << (backends.keyboard == "none" ? " (events are recorded only)" : "") << "\n";
      std::cout << "  pointer injection: " << backends.pointer
                << (backends.pointer == "none" ? " (touch and gesture are recorded only)" : "")
                << "\n";
    }
    return 0;
  }

  return std::unexpected("unknown remote subcommand: " + args[1]);
}

}  // namespace hyprshare::cli
