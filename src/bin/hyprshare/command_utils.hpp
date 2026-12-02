#pragma once

#include <array>
#include <cstdint>
#include <cstdlib>
#include <expected>
#include <filesystem>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace hyprshare::cli {

bool take_flag(std::vector<std::string>& args, std::string_view flag);

std::optional<std::string> take_option(std::vector<std::string>& args, std::string_view name);

// Options the CLI understands anywhere. An option nobody recognises is a typo,
// and silently ignoring it changes behaviour in ways the user cannot see:
// `--jso` used to fall through as text output instead of JSON, and
// `app launch --dry-rum` launched the application for real.
bool is_known_option(std::string_view name);

// True when the option takes a value, so the scanner can skip it: it keeps
// `clipboard write --text --literal` working.
bool option_takes_value(std::string_view name);

// The closest known option within a small edit distance, or empty.
std::string suggest_option(std::string_view name);

// Returns the first `--option` the CLI does not recognise, stopping at a bare
// `--` (end-of-options marker).
std::optional<std::string> find_unknown_option(const std::vector<std::string>& args);

std::expected<std::uint16_t, std::string> parse_port_value(std::string_view value);

std::expected<std::uint32_t, std::string> parse_ttl_value(std::string_view value);

std::expected<std::uint32_t, std::string> parse_count_value(std::string_view value);

std::expected<std::uint32_t, std::string> parse_timeout_value(std::string_view value);

std::expected<std::uintmax_t, std::string> parse_byte_count_value(std::string_view value);

std::expected<std::pair<std::string, std::uint16_t>, std::string> parse_endpoint_value(std::string_view endpoint);

std::expected<std::string, std::string> generate_receiver_token();

std::expected<std::optional<std::string>, std::string> resolve_receiver_token(
  const std::optional<std::string>& token,
  bool generate_token,
  bool json);

std::filesystem::path expand_home_path(const std::filesystem::path& path);

std::expected<std::filesystem::path, std::string> resolve_user_path(const std::filesystem::path& path);

}  // namespace hyprshare::cli
