git_btn = document.getElementById("git_btn");
link_btn = document.getElementById("link_btn");

if (git_btn) {
    git_btn.addEventListener("click", function() {
        window.open("https://github.com/Anusree123Anu", "_blank");
    });
}

if (link_btn) {
    link_btn.addEventListener("click", function() {
        window.open("https://www.linkedin.com/in/anusree-pnair", "_blank");
    });
}