#ifndef TEXT_FORMAT_H
#define TEXT_FORMAT_H

#include <cstdio>
#include <stdexcept>
#include <string>

namespace TextFormat {

template<typename... Args>
void appendFormat(std::string &text, const char *format, Args... args) {
    int size = std::snprintf(nullptr, 0, format, args...);
    if (size < 0) throw std::runtime_error("could not format text");
    auto start = text.size();
    auto capacity = static_cast<std::size_t>(size) + 1;
    text.resize(start + capacity);
    if (std::snprintf(&text[start], capacity, format, args...) != size)
        throw std::runtime_error("could not format text");
    text.resize(start + size);
}

template<typename... Args>
std::string format(const char *pattern, Args... args) {
    std::string text;
    appendFormat(text, pattern, args...);
    return text;
}

}  // namespace TextFormat

#endif
