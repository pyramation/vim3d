/* The stb image libraries (https://github.com/nothings/stb), public domain or MIT
 * (LICENSE-stb.txt): reading PNG, JPG, PPM and other pictures for textures, and
 * writing PNG frames. */
#define STB_IMAGE_IMPLEMENTATION
#define STB_IMAGE_WRITE_IMPLEMENTATION
#if defined(__clang__) || defined(__GNUC__)
#pragma GCC diagnostic ignored "-Wunused-function"
#pragma GCC diagnostic ignored "-Wmissing-field-initializers"
#pragma GCC diagnostic ignored "-Wsign-compare"
#endif
#include "stb_image.h"
#include "stb_image_write.h"
