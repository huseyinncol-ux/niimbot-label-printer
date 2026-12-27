const wantsGuide = location.hash === "#guide";      // Shell.start() changes the address
Shell.start();
if (wantsGuide) Guide.open();
