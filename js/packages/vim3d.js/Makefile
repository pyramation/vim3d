# Builds vim3d with Emscripten: run inside emsdk (scripts/build-wasm.sh does it in Docker).
ROOT     := ../../..
SRC      := $(ROOT)/src
OUT      := dist
OBJDIR   := build/obj
NAME     := vim3d-wasm

CXX      ?= em++
SRCFILES := $(wildcard $(SRC)/*.cpp $(SRC)/primitives/*.cpp $(SRC)/third_party/*.cpp) native/compat.cpp native/immediate.cpp native/wrap.cpp native/web.cpp
OBJFILES := $(addprefix $(OBJDIR)/,$(notdir $(SRCFILES:.cpp=.o)))
HEADERS  := $(wildcard $(SRC)/*.h $(SRC)/primitives/*.h) native/compat.h native/font8x13.h

vpath %.cpp $(SRC) $(SRC)/primitives $(SRC)/third_party native

BASEFLAGS := -std=c++14 -O2 -I$(SRC) -Inative -w
CXXFLAGS := $(BASEFLAGS) -include native/compat.h
LDFLAGS  := -O2 -lglut -lGL -lGLU \
	-sLEGACY_GL_EMULATION=1 -sGL_UNSAFE_OPTS=0 \
	-sALLOW_MEMORY_GROWTH=1 -sSTACK_SIZE=8MB \
	-sMODULARIZE=1 -sEXPORT_ES6=1 -sEXPORT_NAME=createVim3dModule \
	-sENVIRONMENT=web \
	-sEXPORTED_RUNTIME_METHODS=FS,ccall -sFORCE_FILESYSTEM=1 \
	--post-js native/post.js

build: $(OUT)/$(NAME).js

# immediate.cpp and wrap.cpp are what the macros route to, so they do not take them
$(OBJDIR)/immediate.o $(OBJDIR)/wrap.o: CXXFLAGS := $(BASEFLAGS)

$(OUT)/$(NAME).js: $(OBJFILES) native/post.js
	@mkdir -p $(OUT)
	rm -f $(OUT)/$(NAME).data
	$(CXX) $(OBJFILES) $(LDFLAGS) -o $@

$(OBJDIR)/%.o: %.cpp $(HEADERS)
	@mkdir -p $(OBJDIR)
	$(CXX) $(CXXFLAGS) -c $< -o $@

clean:
	rm -rf build $(OUT)/$(NAME).*

.PHONY: build clean
