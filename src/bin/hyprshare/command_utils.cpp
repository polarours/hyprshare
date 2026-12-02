#include "command_utils.hpp"

#include <algorithm>
#include <array>
#include <cctype>
#include <filesystem>
#include <fstream>
#include <limits>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

namespace hyprshare::cli {

bool take_flag(std::vector<std::string>& args, const std::string_view flag) {
  const auto it = std::find(args.begin(), args.end(), flag);
  if (it == args.end()) {
    return false;
  }
  args.erase(it);
  return true;
}

std::optional<std::string> take_option(std::vector<std::string>& args, const std::string_view name) {
  for (std::size_t index = 0; index < args.size(); ++index) {
    if (args[index] == name) {
      if (index + 1 >= args.size()) {
        return std::nullopt;
      }
      std::string value = args[index + 1];
      args.erase(args.begin() + static_cast<std::ptrdiff_t>(index), args.begin() + static_cast<std::ptrdiff_t>(index + 2));
      return value;
    }
  }
  return std::nullopt;
}

namespace {

// Value-taking options. Kept in one place so the pre-dispatch scanner can skip
// the token that follows them.
constexpr std::string_view kValueOptions[] = {
  "--address", "--allow-peer", "--announce-name", "--app", "--bucket", "--count",
  "--description", "--device", "--email", "--endpoint", "--expires-in", "--fail-on",
  "--format", "--fps", "--from-file", "--height", "--host", "--label", "--manifest",
  "--max-bytes", "--name", "--older-than", "--order", "--output", "--path", "--pattern",
  "--port", "--provider", "--secret", "--sort-by", "--text", "--timeout", "--tls-ca",
  "--tls-cert", "--tls-key", "--to", "--to-discovered", "--token", "--type", "--url",
  "--width",
};

constexpr std::string_view kFlagOptions[] = {
  "--all", "--announce", "--detach", "--dry-run", "--extract", "--foreground",
  "--generate-token", "--help", "--include-hidden", "--insecure", "--json",
  "--no-announce", "--no-recursive", "--stage", "--tls", "--token-required",
  "--version", "--with-self", "--yes",
};

std::size_t edit_distance(const std::string_view left, const std::string_view right) {
  std::vector<std::size_t> previous(right.size() + 1);
  std::vector<std::size_t> current(right.size() + 1);
  for (std::size_t index = 0; index <= right.size(); ++index) {
    previous[index] = index;
  }
  for (std::size_t row = 1; row <= left.size(); ++row) {
    current[0] = row;
    for (std::size_t column = 1; column <= right.size(); ++column) {
      const std::size_t cost = left[row - 1] == right[column - 1] ? 0U : 1U;
      current[column] = std::min({previous[column] + 1, current[column - 1] + 1, previous[column - 1] + cost});
    }
    previous = current;
  }
  return previous[right.size()];
}

}  // namespace

bool is_known_option(const std::string_view name) {
  for (const auto option : kValueOptions) {
    if (option == name) {
      return true;
    }
  }
  for (const auto option : kFlagOptions) {
    if (option == name) {
      return true;
    }
  }
  return false;
}

bool option_takes_value(const std::string_view name) {
  for (const auto option : kValueOptions) {
    if (option == name) {
      return true;
    }
  }
  return false;
}

std::string suggest_option(const std::string_view name) {
  std::string best;
  std::size_t best_distance = 3;
  for (const auto option : kValueOptions) {
    const auto distance = edit_distance(name, option);
    if (distance < best_distance) {
      best_distance = distance;
      best = std::string(option);
    }
  }
  for (const auto option : kFlagOptions) {
    const auto distance = edit_distance(name, option);
    if (distance < best_distance) {
      best_distance = distance;
      best = std::string(option);
    }
  }
  return best;
}

std::optional<std::string> find_unknown_option(const std::vector<std::string>& args) {
  for (std::size_t index = 0; index < args.size(); ++index) {
    const std::string& token = args[index];
    if (token == "--") {
      return std::nullopt;
    }
    if (token.size() < 3 || token.compare(0, 2, "--") != 0) {
      continue;
    }
    if (!is_known_option(token)) {
      return token;
    }
    if (option_takes_value(token) && index + 1 < args.size()) {
      ++index;  // The value may legitimately look like an option.
    }
  }
  return std::nullopt;
}

std::expected<std::uint16_t, std::string> parse_port_value(const std::string_view value) {
  try {
    const auto parsed = std::stoul(std::string(value));
    if (parsed > 65535UL) {
      return std::unexpected("port out of range: " + std::string(value));
    }
    return static_cast<std::uint16_t>(parsed);
  } catch (const std::exception&) {
    return std::unexpected("invalid port value: " + std::string(value));
  }
}

std::expected<std::uint32_t, std::string> parse_ttl_value(const std::string_view value) {
  try {
    const auto parsed = std::stoul(std::string(value));
    if (parsed > std::numeric_limits<std::uint32_t>::max()) {
      return std::unexpected("ttl out of range: " + std::string(value));
    }
    return static_cast<std::uint32_t>(parsed);
  } catch (const std::exception&) {
    return std::unexpected("invalid ttl value: " + std::string(value));
  }
}

std::expected<std::uint32_t, std::string> parse_count_value(const std::string_view value) {
  try {
    const auto parsed = std::stoul(std::string(value));
    if (parsed > std::numeric_limits<std::uint32_t>::max()) {
      return std::unexpected("count out of range: " + std::string(value));
    }
    return static_cast<std::uint32_t>(parsed);
  } catch (const std::exception&) {
    return std::unexpected("invalid count value: " + std::string(value));
  }
}

std::expected<std::uint32_t, std::string> parse_timeout_value(const std::string_view value) {
  try {
    const auto parsed = std::stoul(std::string(value));
    if (parsed > std::numeric_limits<std::uint32_t>::max()) {
      return std::unexpected("timeout out of range: " + std::string(value));
    }
    return static_cast<std::uint32_t>(parsed);
  } catch (const std::exception&) {
    return std::unexpected("invalid timeout value: " + std::string(value));
  }
}

std::expected<std::uintmax_t, std::string> parse_byte_count_value(const std::string_view value) {
  if (value.empty() || std::any_of(value.begin(), value.end(), [](const unsigned char ch) {
        return !std::isdigit(ch);
      })) {
    return std::unexpected("invalid byte count value: " + std::string(value));
  }

  try {
    return static_cast<std::uintmax_t>(std::stoull(std::string(value)));
  } catch (const std::exception&) {
    return std::unexpected("byte count out of range: " + std::string(value));
  }
}

std::expected<std::pair<std::string, std::uint16_t>, std::string> parse_endpoint_value(const std::string_view endpoint) {
  const auto separator = endpoint.rfind(':');
  if (separator == std::string_view::npos || separator == 0 || separator + 1 >= endpoint.size()) {
    return std::unexpected("endpoint must be in host:port form");
  }

  const auto port = parse_port_value(endpoint.substr(separator + 1));
  if (!port.has_value()) {
    return std::unexpected(port.error());
  }

  return std::pair<std::string, std::uint16_t>{
    std::string(endpoint.substr(0, separator)),
    *port,
  };
}

std::expected<std::string, std::string> generate_receiver_token() {
  std::ifstream input("/dev/urandom", std::ios::binary);
  if (!input.is_open()) {
    return std::unexpected("failed to open /dev/urandom for receiver token generation");
  }

  std::array<unsigned char, 16> bytes{};
  input.read(reinterpret_cast<char*>(bytes.data()), static_cast<std::streamsize>(bytes.size()));
  if (input.gcount() != static_cast<std::streamsize>(bytes.size())) {
    return std::unexpected("failed to read random bytes for receiver token generation");
  }

  constexpr char hex_digits[] = "0123456789abcdef";
  std::string token;
  token.reserve(bytes.size() * 2);
  for (const auto byte : bytes) {
    token.push_back(hex_digits[(byte >> 4) & 0x0F]);
    token.push_back(hex_digits[byte & 0x0F]);
  }
  return token;
}

std::expected<std::optional<std::string>, std::string> resolve_receiver_token(
  const std::optional<std::string>& token,
  const bool generate_token,
  const bool json) {
  if (token.has_value() && generate_token) {
    return std::unexpected("--token and --generate-token cannot be used together");
  }
  if (generate_token && json) {
    return std::unexpected("--generate-token cannot be used with --json yet because the token must be visible before the command starts");
  }
  if (!generate_token) {
    return token;
  }
  return generate_receiver_token();
}

std::filesystem::path expand_home_path(const std::filesystem::path& path) {
  const std::string value = path.string();
  if (value == "~") {
    if (const char* home = std::getenv("HOME"); home != nullptr && *home != '\0') {
      return home;
    }
    return {};
  }
  if (value.rfind("~/", 0) == 0) {
    if (const char* home = std::getenv("HOME"); home != nullptr && *home != '\0') {
      return std::filesystem::path(home) / value.substr(2);
    }
    return {};
  }
  return path;
}

std::expected<std::filesystem::path, std::string> resolve_user_path(const std::filesystem::path& path) {
  const auto expanded = expand_home_path(path);
  if (expanded.empty()) {
    return std::unexpected("failed to expand path: " + path.string());
  }

  std::error_code error;
  const auto absolute = std::filesystem::absolute(expanded, error);
  if (error) {
    return std::unexpected("failed to resolve path `" + path.string() + "`: " + error.message());
  }
  return absolute;
}

}  // namespace hyprshare::cli
